from datetime import datetime
from typing import Any

from django.db.models import Count
from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from accounts.models import User
from accounts.permissions import current_user, require_roles
from accounts.roles import Role
from certificates.models import Certificate
from companies.models import Company, CompanyMembership
from companies.permissions import owned_company
from core.errors import not_found
from quizzes.models import QuizAttempt
from submissions.models import Evaluation, Submission
from submissions.services import overall_percent

from . import services
from .models import Invitation, PipelineEntry

router = Router(tags=["recruitment"])
engineer_router = Router(tags=["recruitment"])
invitation_router = Router(tags=["recruitment"])


class InvitationIn(Schema):
    scheduled_at: datetime
    format: str = Field(pattern="^(video|onsite|phone)$")
    message: str = Field(default="", max_length=2000)


class StageIn(Schema):
    stage: str = Field(max_length=24)
    note: str = Field(default="", max_length=300)


class TalentPoolIn(Schema):
    engineer_id: int
    stage: str = Field(default="shortlisted", pattern="^(qualified|shortlisted)$")


class OfferIn(Schema):
    note: str = Field(default="", max_length=2000)


class RespondIn(Schema):
    accept: bool


class InvitationOut(Schema):
    id: int
    scheduled_at: datetime
    format: str
    message: str
    status: str
    recruiter_name: str
    created_at: datetime


class EntryOut(Schema):
    id: int
    engineer_id: int
    engineer_name: str
    company_id: int
    company_name: str
    challenge_id: int | None
    challenge_title: str | None
    engineer_headline: str
    recommended: bool
    stage: str
    notes: str
    invitations: list[InvitationOut]
    offers: int
    updated_at: datetime


class ContributionOut(Schema):
    challenge_title: str
    company_name: str
    percent: int | None
    feedback: str | None
    recommend_interview: bool
    pr_url: str
    certificate_id: str | None
    accepted_at: datetime


class PassedQuizOut(Schema):
    challenge_title: str
    score: int | None


class TalentOut(Schema):
    engineer_id: int
    engineer_name: str
    accepted: int
    certificate_companies: list[str]


class EntryDetailOut(EntryOut):
    history: list[dict[str, Any]]
    contributions: list[ContributionOut]
    passed_quizzes: list[PassedQuizOut]


class OfferOut(Schema):
    id: int
    entry_id: int
    note: str
    created_at: datetime


class MyEntryOut(EntryOut):
    history: list[dict[str, Any]]


class MyRecruitmentOut(Schema):
    entries: list[MyEntryOut]


def _invitation_out(invitation: Invitation) -> InvitationOut:
    return InvitationOut(
        id=invitation.pk,
        scheduled_at=invitation.scheduled_at,
        format=invitation.format,
        message=invitation.message,
        status=invitation.status,
        recruiter_name=invitation.recruiter_name,
        created_at=invitation.created_at,
    )


def _entry_out(entry: PipelineEntry) -> EntryOut:
    return EntryOut(
        id=entry.pk,
        engineer_id=entry.engineer_id,
        engineer_name=entry.engineer.name,
        company_id=entry.company_id,
        company_name=entry.company.legal_name,
        challenge_id=entry.challenge_id,
        challenge_title=entry.challenge.title if entry.challenge else None,
        engineer_headline=getattr(getattr(entry.engineer, "engineer_profile", None), "headline", ""),
        recommended=Evaluation.objects.filter(
            submission__engineer_id=entry.engineer_id,
            submission__challenge__company_id=entry.company_id,
            recommend_interview=True,
        ).exists(),
        stage=entry.stage,
        notes=entry.notes,
        invitations=[_invitation_out(i) for i in entry.invitations.all()],
        offers=len(entry.offers.all()),
        updated_at=entry.updated_at,
    )


def _detail_out(entry: PipelineEntry) -> EntryDetailOut:
    base = _entry_out(entry).model_dump()
    return EntryDetailOut(
        **base,
        history=services.history(entry),
        contributions=_contributions(entry),
        passed_quizzes=[
            PassedQuizOut(challenge_title=a.challenge.title, score=a.score)
            for a in QuizAttempt.objects.filter(engineer_id=entry.engineer_id, passed=True).select_related("challenge")
        ],
    )


def _contributions(entry: PipelineEntry) -> list[ContributionOut]:
    """The engineer's accepted work. Written feedback is shown only for the recruiting company's own challenges."""
    out: list[ContributionOut] = []
    accepted = Submission.objects.filter(engineer_id=entry.engineer_id, status=Submission.Status.ACCEPTED)
    for submission in accepted.select_related("challenge__company").order_by("-updated_at"):
        evaluation = (
            submission.evaluations.filter(decision=Evaluation.Decision.ACCEPTED).order_by("-created_at").first()
        )
        certificate = Certificate.objects.filter(submission=submission).values_list("public_id", flat=True).first()
        own = submission.challenge.company_id == entry.company_id
        out.append(
            ContributionOut(
                challenge_title=submission.challenge.title,
                company_name=submission.challenge.company.legal_name,
                percent=overall_percent(evaluation) if evaluation else None,
                feedback=evaluation.feedback if evaluation and own else None,
                recommend_interview=bool(evaluation and evaluation.recommend_interview),
                pr_url=submission.pr_url,
                certificate_id=certificate,
                accepted_at=submission.updated_at,
            )
        )
    return out


def _recruiting_companies(user: User) -> list[int]:
    owned = list(Company.objects.filter(owner=user).values_list("pk", flat=True))
    member = list(
        CompanyMembership.objects.filter(user=user, role=CompanyMembership.Role.RECRUITER).values_list(
            "company_id", flat=True
        )
    )
    return [*owned, *member]


@router.get("/pipeline", response=list[EntryOut], summary="Pipeline of the companies you recruit for")
def pipeline(request: HttpRequest) -> list[EntryOut]:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    entries = (
        PipelineEntry.objects.filter(company_id__in=_recruiting_companies(user))
        .select_related("company", "engineer__engineer_profile", "challenge")
        .prefetch_related("invitations", "offers")
    )
    return [_entry_out(e) for e in entries]


class RecruitingCompanyOut(Schema):
    id: int
    name: str


@router.get("/companies", response=list[RecruitingCompanyOut], summary="Companies you recruit for")
def recruiting_companies(request: HttpRequest) -> list[RecruitingCompanyOut]:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    companies = Company.objects.filter(pk__in=_recruiting_companies(user)).order_by("legal_name")
    return [RecruitingCompanyOut(id=c.pk, name=c.legal_name) for c in companies]


@router.get("/talent", response=list[TalentOut], summary="Engineers with accepted work who are not in your pipeline")
def talent(request: HttpRequest) -> list[TalentOut]:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    companies = _recruiting_companies(user)
    in_pipeline = PipelineEntry.objects.filter(company_id__in=companies).values_list("engineer_id", flat=True)
    accepted = (
        Submission.objects.filter(status=Submission.Status.ACCEPTED)
        .exclude(engineer_id__in=in_pipeline)
        .values("engineer_id", "engineer__name")
        .annotate(count=Count("id"))
        .order_by("-count", "engineer__name")[:20]
    )
    issuers: dict[int, list[str]] = {}
    ids = [row["engineer_id"] for row in accepted]
    for engineer_id, name in Certificate.objects.filter(engineer_id__in=ids).values_list(
        "engineer_id", "company__legal_name"
    ):
        issuers.setdefault(engineer_id, []).append(name)
    return [
        TalentOut(
            engineer_id=row["engineer_id"],
            engineer_name=row["engineer__name"],
            accepted=row["count"],
            certificate_companies=sorted(set(issuers.get(row["engineer_id"], []))),
        )
        for row in accepted
    ]


@router.post("/pipeline", response=EntryOut, summary="Add an engineer from the talent pool")
def add_candidate(request: HttpRequest, payload: TalentPoolIn) -> EntryOut:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    company = owned_company(user)
    if company is None:
        membership = (
            CompanyMembership.objects.filter(user=user, role=CompanyMembership.Role.RECRUITER)
            .select_related("company")
            .first()
        )
        company = membership.company if membership else None
    if company is None:
        raise not_found("No company to recruit for")
    engineer = User.objects.filter(pk=payload.engineer_id).first()
    if engineer is None:
        raise not_found("Engineer not found")
    return _entry_out(services.add_from_talent_pool(user, company, engineer, payload.stage))


@router.get("/pipeline/{entry_id}", response=EntryDetailOut, summary="Candidate detail and history")
def entry_detail(request: HttpRequest, entry_id: int) -> EntryDetailOut:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    return _detail_out(services.entry_for(user, entry_id))


@router.post("/pipeline/{entry_id}/stage", response=EntryDetailOut, summary="Move a candidate between stages")
def move(request: HttpRequest, entry_id: int, payload: StageIn) -> EntryDetailOut:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    entry = services.entry_for(user, entry_id)
    services.move_stage(user, entry, payload.stage, payload.note)
    return _detail_out(entry)


@router.post("/pipeline/{entry_id}/shortlist", response=EntryDetailOut, summary="Shortlist a candidate")
def shortlist(request: HttpRequest, entry_id: int) -> EntryDetailOut:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    entry = services.entry_for(user, entry_id)
    services.shortlist(user, entry)
    return _detail_out(entry)


@router.post("/pipeline/{entry_id}/invitations", response=InvitationOut, summary="Invite a candidate to interview")
def invite(request: HttpRequest, entry_id: int, payload: InvitationIn) -> InvitationOut:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    entry = services.entry_for(user, entry_id)
    return _invitation_out(services.invite(user, entry, payload.scheduled_at, payload.format, payload.message))


@router.post("/pipeline/{entry_id}/offer", response=OfferOut, summary="Record an offer (stage must be offer)")
def offer(request: HttpRequest, entry_id: int, payload: OfferIn) -> OfferOut:
    user = require_roles(request, [Role.RECRUITER, Role.COMPANY])
    entry = services.entry_for(user, entry_id)
    created = services.create_offer(user, entry, payload.note)
    return OfferOut(id=created.pk, entry_id=entry.pk, note=created.note, created_at=created.created_at)


@engineer_router.get("/recruitment", response=MyRecruitmentOut, summary="Your recruitment status")
def my_recruitment(request: HttpRequest) -> MyRecruitmentOut:
    user = current_user(request)
    entries = (
        PipelineEntry.objects.filter(engineer=user)
        .select_related("company", "engineer__engineer_profile", "challenge")
        .prefetch_related("invitations", "offers", "history")
    )
    return MyRecruitmentOut(
        entries=[MyEntryOut(**_entry_out(e).model_dump(), history=services.history(e)) for e in entries]
    )


@invitation_router.post(
    "/{invitation_id}/respond", response=InvitationOut, summary="Accept or decline an interview invitation"
)
def respond(request: HttpRequest, invitation_id: int, payload: RespondIn) -> InvitationOut:
    user = current_user(request)
    invitation = services.invitation_for(user, invitation_id)
    return _invitation_out(services.respond(user, invitation, payload.accept))
