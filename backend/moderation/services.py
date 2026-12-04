from typing import Any

from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from accounts.models import User
from core.errors import bad_request, not_found
from core.security import scrub

from .models import AuditLog, FraudFlag, Report
from .risk import ChallengeFacts, Indicator

REPEATED_COMPLAINTS_THRESHOLD = 3
HIGH_RISK_REPORTERS = 5
FLAG_NOTE_MIN = 10
APPEAL_MIN = 20


def audit(
    action: str,
    *,
    actor: Any = None,
    subject_type: str = "",
    subject_id: object = "",
    details: dict[str, Any] | None = None,
) -> AuditLog:
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        action=action,
        subject_type=subject_type,
        subject_id=str(subject_id or ""),
        details=scrub(details or {}),
    )


def raise_flag(
    *,
    rule: str,
    risk: str,
    reason: str,
    subject_type: str,
    subject_id: object,
    subject_user: Any = None,
    evidence: dict[str, Any] | None = None,
) -> FraudFlag:
    """Record an explainable indicator for human review. It never blocks, suspends or penalises anyone."""
    subject_key = str(subject_id)
    flag, created = FraudFlag.objects.get_or_create(
        rule=rule,
        subject_type=subject_type,
        subject_id=subject_key,
        defaults={
            "risk": risk,
            "reason": reason,
            "evidence": evidence or {},
            "subject_user": subject_user if getattr(subject_user, "pk", None) else None,
        },
    )
    if not created:
        flag.reason = reason
        flag.evidence = evidence or {}
        if flag.status != FraudFlag.Status.DISMISSED:
            flag.risk = risk
        flag.save(update_fields=["reason", "evidence", "risk"])
    if created:
        audit(
            "fraud.flag_raised",
            subject_type=subject_type,
            subject_id=subject_key,
            details={"rule": rule, "risk": risk, "flagId": flag.pk},
        )
    return flag


def record_indicators(
    indicators: list[Indicator], *, subject_type: str, subject_id: object, subject_user: Any = None
) -> list[FraudFlag]:
    flags: list[FraudFlag] = []
    for indicator in indicators:
        if indicator.risk == "low":
            continue
        flags.append(
            raise_flag(
                rule=indicator.rule,
                risk=indicator.risk,
                reason=indicator.reason,
                subject_type=subject_type,
                subject_id=subject_id,
                subject_user=subject_user,
                evidence=dict(indicator.evidence),
            )
        )
    return flags


def challenge_facts(challenge: Any) -> ChallengeFacts:
    return ChallengeFacts(
        id=str(challenge.pk),
        company_id=str(challenge.company_id),
        title=challenge.title,
        summary=challenge.summary,
        description=challenge.description,
        category=challenge.category,
        compensation_type=challenge.compensation_type,
        compensation_amount=float(challenge.compensation_amount),
        max_effort_hours=challenge.max_effort_hours,
        estimated_hours=challenge.estimated_hours,
        has_vacancy=False,
    )


def file_report(reporter: User, target_type: str, target_id: str, reason: str, details: str) -> Report:
    with transaction.atomic():
        report = Report.objects.create(
            reporter=reporter, target_type=target_type, target_id=target_id, reason=reason, details=details
        )
        audit(
            "fraud.report_created",
            actor=reporter,
            subject_type=target_type,
            subject_id=target_id,
            details={"reportId": report.pk, "reason": reason},
        )
        _check_repeated_complaints(target_type, target_id)
    return report


def _check_repeated_complaints(target_type: str, target_id: str) -> None:
    open_reports = Report.objects.filter(
        target_type=target_type, target_id=target_id, status__in=["open", "investigating"]
    )
    reporters = open_reports.values("reporter").distinct().count()
    if reporters < REPEATED_COMPLAINTS_THRESHOLD:
        return
    subject = {"company": "company", "challenge": "challenge", "submission": "submission"}.get(target_type, "user")
    raise_flag(
        rule="repeated-complaints",
        risk="high" if reporters >= HIGH_RISK_REPORTERS else "medium",
        reason=f"{reporters} different users have open reports about this {target_type}.",
        subject_type=subject,
        subject_id=target_id,
        evidence={"openReports": open_reports.count(), "distinctReporters": reporters},
    )


def appeal(user: User, flag_id: int, text: str) -> FraudFlag:
    if len(text.strip()) < APPEAL_MIN:
        raise bad_request(f"Explain the context in at least {APPEAL_MIN} characters", "validation")
    flag = FraudFlag.objects.filter(pk=flag_id, subject_user=user).first()
    if flag is None:
        raise not_found("Flag not found for your account")
    flag.appeal_text = text.strip()
    flag.appealed_at = timezone.now()
    if flag.status == FraudFlag.Status.CONFIRMED:
        flag.status = FraudFlag.Status.INVESTIGATING
    flag.save(update_fields=["appeal_text", "appealed_at", "status"])
    audit("fraud.flag_appealed", actor=user, subject_type="fraud_flag", subject_id=flag.pk)
    return flag


def resolve_flag(admin: User, flag: FraudFlag, status: str, note: str) -> FraudFlag:
    if status in (FraudFlag.Status.CONFIRMED, FraudFlag.Status.DISMISSED) and len(note.strip()) < FLAG_NOTE_MIN:
        raise bad_request("Record the reason for this resolution (10+ characters)", "validation")
    flag.status = status
    flag.resolution_note = note.strip()
    flag.reviewed_by = admin
    flag.reviewed_at = timezone.now()
    flag.save(update_fields=["status", "resolution_note", "reviewed_by", "reviewed_at"])
    audit(
        f"fraud.flag_{status}",
        actor=admin,
        subject_type="fraud_flag",
        subject_id=flag.pk,
        details={"note": note.strip()},
    )
    return flag


def resolve_report(admin: User, report: Report, status: str, note: str) -> Report:
    report.status = status
    report.resolution_note = note.strip()
    report.save(update_fields=["status", "resolution_note", "updated_at"])
    audit(
        f"fraud.report_{status}",
        actor=admin,
        subject_type="fraud_report",
        subject_id=report.pk,
        details={"note": note.strip()},
    )
    return report


def open_report_counts() -> dict[str, int]:
    return {row["status"]: row["n"] for row in Report.objects.values("status").annotate(n=Count("id"))}
