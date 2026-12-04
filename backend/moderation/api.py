from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from django.http import HttpRequest
from ninja import Query, Router, Schema
from pydantic import Field

from accounts.permissions import current_user, require_roles
from accounts.roles import Role
from challenges.models import Challenge
from companies.permissions import owned_company
from core.errors import bad_request, not_found
from core.ratelimit import by_user, rate_limit

from . import services
from .models import AuditLog, FraudFlag, Report
from .risk import ChallengeFacts, challenge_indicators

router = Router(tags=["moderation"])
admin_router = Router(tags=["moderation"])

TargetType = Literal["user", "company", "challenge", "submission"]
FlagStatus = Literal["open", "investigating", "confirmed", "dismissed"]
ReportStatus = Literal["investigating", "resolved", "dismissed"]


class ReportIn(Schema):
    target_type: TargetType
    target_id: str = Field(min_length=1, max_length=64)
    reason: str = Field(min_length=3, max_length=120)
    details: str = Field(min_length=10, max_length=2000)


class ReportOut(Schema):
    id: int
    target_type: str
    target_id: str
    reason: str
    status: str
    created_at: datetime


class FlagOut(Schema):
    id: int
    rule: str
    risk: str
    reason: str
    status: str
    appeal_text: str
    appealed_at: datetime | None
    resolution_note: str
    subject_type: str
    subject_id: str
    created_at: datetime


class AppealIn(Schema):
    text: str = Field(min_length=20, max_length=2000)


class ChallengeCheckIn(Schema):
    id: int | None = None
    title: str = Field(default="", max_length=200)
    summary: str = Field(default="", max_length=400)
    description: str = Field(default="", max_length=6000)
    category: Literal["hiring", "paid", "open-source"] = "paid"
    compensation_type: Literal["paid", "unpaid", "bounty"] = "paid"
    compensation_amount: Decimal = Field(default=Decimal("0"), ge=0)
    max_effort_hours: int = Field(default=0, ge=0, le=1000)
    estimated_hours: int = Field(default=0, ge=0, le=1000)


class IndicatorOut(Schema):
    rule: str
    risk: str
    reason: str


class FlagUpdateIn(Schema):
    status: Literal["open", "investigating", "confirmed", "dismissed"]
    note: str = Field(default="", max_length=2000)


class ReportUpdateIn(Schema):
    status: ReportStatus
    note: str = Field(default="", max_length=2000)


class AdminReportOut(Schema):
    id: int
    reporter_email: str
    target_type: str
    target_id: str
    reason: str
    details: str
    status: str
    resolution_note: str
    created_at: datetime


class AdminFlagOut(FlagOut):
    subject_email: str | None


class AuditOut(Schema):
    id: int
    action: str
    actor_email: str | None
    subject_type: str
    subject_id: str
    details: dict[str, Any]
    created_at: datetime


class AuditQuery(Schema):
    limit: int = Field(default=100, ge=1, le=500)


def _flag_out(flag: FraudFlag) -> FlagOut:
    return FlagOut(
        id=flag.pk,
        rule=flag.rule,
        risk=flag.risk,
        reason=flag.reason,
        status=flag.status,
        appeal_text=flag.appeal_text,
        appealed_at=flag.appealed_at,
        resolution_note=flag.resolution_note,
        subject_type=flag.subject_type,
        subject_id=flag.subject_id,
        created_at=flag.created_at,
    )


@router.post("/reports", response=ReportOut, summary="Report a user, company, challenge or submission")
@rate_limit("report", limit=20, window=3600, key=by_user)
def create_report(request: HttpRequest, payload: ReportIn) -> ReportOut:
    user = current_user(request)
    report = services.file_report(
        user, payload.target_type, payload.target_id, payload.reason.strip(), payload.details.strip()
    )
    return ReportOut(
        id=report.pk,
        target_type=report.target_type,
        target_id=report.target_id,
        reason=report.reason,
        status=report.status,
        created_at=report.created_at,
    )


@router.get("/my-flags", response=list[FlagOut], summary="Flags raised about your own account")
def my_flags(request: HttpRequest) -> list[FlagOut]:
    user = current_user(request)
    return [_flag_out(f) for f in FraudFlag.objects.filter(subject_user=user)]


@router.post("/flags/{flag_id}/appeal", response=FlagOut, summary="Appeal a flag about your account")
@rate_limit("appeal", limit=10, window=3600, key=by_user)
def appeal(request: HttpRequest, flag_id: int, payload: AppealIn) -> FlagOut:
    user = current_user(request)
    return _flag_out(services.appeal(user, flag_id, payload.text))


@router.post(
    "/challenge-check", response=list[IndicatorOut], summary="Preview challenge risk indicators (company users)"
)
def challenge_check(request: HttpRequest, payload: ChallengeCheckIn) -> list[IndicatorOut]:
    user = require_roles(request, [Role.COMPANY])
    company = owned_company(user)
    if company is None:
        raise bad_request("Save company details first", "company_required")
    siblings = [
        services.challenge_facts(c) for c in Challenge.objects.filter(company=company).exclude(pk=payload.id or 0)
    ]
    facts = ChallengeFacts(
        id=str(payload.id or 0),
        company_id=str(company.pk),
        title=payload.title,
        summary=payload.summary,
        description=payload.description,
        category=payload.category,
        compensation_type=payload.compensation_type,
        compensation_amount=float(payload.compensation_amount),
        max_effort_hours=payload.max_effort_hours,
        estimated_hours=payload.estimated_hours,
        has_vacancy=False,
    )
    return [IndicatorOut(rule=i.rule, risk=i.risk, reason=i.reason) for i in challenge_indicators(facts, siblings)]


@admin_router.get("/fraud/flags", response=list[AdminFlagOut], summary="Fraud flags, filterable by status")
def admin_flags(request: HttpRequest, status: str = "all") -> list[AdminFlagOut]:
    require_roles(request, [Role.ADMIN])
    queryset = FraudFlag.objects.select_related("subject_user").order_by("created_at")
    if status != "all":
        queryset = queryset.filter(status=status)
    return [
        AdminFlagOut(**_flag_out(f).model_dump(), subject_email=f.subject_user.email if f.subject_user else None)
        for f in queryset[:200]
    ]


@admin_router.patch("/fraud/flags/{flag_id}", response=FlagOut, summary="Move a flag through review")
def admin_update_flag(request: HttpRequest, flag_id: int, payload: FlagUpdateIn) -> FlagOut:
    admin = require_roles(request, [Role.ADMIN])
    flag = FraudFlag.objects.filter(pk=flag_id).first()
    if flag is None:
        raise not_found("Flag not found")
    return _flag_out(services.resolve_flag(admin, flag, payload.status, payload.note))


@admin_router.get("/fraud/reports", response=list[AdminReportOut], summary="Reports, newest first")
def admin_reports(request: HttpRequest) -> list[AdminReportOut]:
    require_roles(request, [Role.ADMIN])
    return [
        AdminReportOut(
            id=r.pk,
            reporter_email=r.reporter.email,
            target_type=r.target_type,
            target_id=r.target_id,
            reason=r.reason,
            details=r.details,
            status=r.status,
            resolution_note=r.resolution_note,
            created_at=r.created_at,
        )
        for r in Report.objects.select_related("reporter")[:200]
    ]


@admin_router.patch("/fraud/reports/{report_id}", summary="Resolve or dismiss a report")
def admin_update_report(request: HttpRequest, report_id: int, payload: ReportUpdateIn) -> dict[str, bool]:
    admin = require_roles(request, [Role.ADMIN])
    report = Report.objects.filter(pk=report_id).first()
    if report is None:
        raise not_found("Report not found")
    services.resolve_report(admin, report, payload.status, payload.note)
    return {"ok": True}


@admin_router.get("/audit", response=list[AuditOut], summary="Audit log, newest first")
def admin_audit(request: HttpRequest, query: Query[AuditQuery]) -> list[AuditOut]:
    require_roles(request, [Role.ADMIN])
    entries = AuditLog.objects.select_related("actor").order_by("-created_at")[: query.limit]
    return [
        AuditOut(
            id=e.pk,
            action=e.action,
            actor_email=e.actor.email if e.actor else None,
            subject_type=e.subject_type,
            subject_id=e.subject_id,
            details=e.details,
            created_at=e.created_at,
        )
        for e in entries
    ]
