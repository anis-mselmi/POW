from typing import Any

from core.security import scrub

from .models import AuditLog, FraudFlag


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
