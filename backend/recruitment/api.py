from datetime import datetime
from typing import Any

from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from accounts.models import User
from accounts.permissions import current_user, require_roles
from accounts.roles import Role
from companies.models import Company, CompanyMembership
from companies.permissions import owned_company
from core.errors import not_found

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
    stage: str
    notes: str
    invitations: list[InvitationOut]
    offers: int
    updated_at: datetime


class EntryDetailOut(EntryOut):
    history: list[dict[str, Any]]


class OfferOut(Schema):
    id: int
    entry_id: int
    note: str
    created_at: datetime


class MyRecruitmentOut(Schema):
    entries: list[EntryOut]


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
        stage=entry.stage,
        notes=entry.notes,
        invitations=[_invitation_out(i) for i in entry.invitations.all()],
        offers=entry.offers.count(),
        updated_at=entry.updated_at,
    )


def _detail_out(entry: PipelineEntry) -> EntryDetailOut:
    base = _entry_out(entry).model_dump()
    return EntryDetailOut(**base, history=services.history(entry))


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
    entries = PipelineEntry.objects.filter(company_id__in=_recruiting_companies(user)).select_related(
        "company", "engineer"
    )
    return [_entry_out(e) for e in entries]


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
    entries = PipelineEntry.objects.filter(engineer=user).select_related("company", "engineer")
    return MyRecruitmentOut(entries=[_entry_out(e) for e in entries])


@invitation_router.post(
    "/{invitation_id}/respond", response=InvitationOut, summary="Accept or decline an interview invitation"
)
def respond(request: HttpRequest, invitation_id: int, payload: RespondIn) -> InvitationOut:
    user = current_user(request)
    invitation = services.invitation_for(user, invitation_id)
    return _invitation_out(services.respond(user, invitation, payload.accept))
