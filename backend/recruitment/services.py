from datetime import datetime
from typing import Any

from django.db import transaction
from django.utils import timezone
from pow_ml.events import EventType

from accounts.models import User
from accounts.roles import Role, has_role
from challenges.models import Challenge
from companies.models import Company, CompanyMembership
from companies.permissions import can_recruit
from core.errors import bad_request, conflict, forbidden, not_found
from events.services import log_event
from notifications.services import notify

from . import rules
from .models import Invitation, Offer, PipelineEntry, StageChange

Stage = PipelineEntry.Stage

LABEL: dict[str, str] = {
    Stage.QUALIFIED: "Qualified",
    Stage.CHALLENGE_COMPLETED: "Challenge completed",
    Stage.SHORTLISTED: "Shortlisted",
    Stage.INTERVIEW: "Interview",
    Stage.OFFER: "Offer",
    Stage.HIRED: "Hired",
    Stage.REJECTED: "Rejected",
}
SYSTEM_ACTOR = "system"


def company_recruiters(company: Company) -> list[User]:
    members = list(
        CompanyMembership.objects.filter(company=company, role=CompanyMembership.Role.RECRUITER).select_related("user")
    )
    return [company.owner, *(m.user for m in members)]


def require_recruiter(user: User, company: Company) -> None:
    if not has_role(user, Role.RECRUITER) and not has_role(user, Role.COMPANY):
        raise forbidden("Switch to a recruiter account to manage candidates.", "not_recruiter")
    if not can_recruit(user, company):
        raise forbidden("This candidate belongs to another company's pipeline.", "wrong_company")


def entry_for(user: User, entry_id: int) -> PipelineEntry:
    entry = PipelineEntry.objects.select_related("company", "engineer").filter(pk=entry_id).first()
    if entry is None:
        raise not_found("Candidate record not found")
    require_recruiter(user, entry.company)
    return entry


def _set_stage(entry: PipelineEntry, to: str, actor: User | None, actor_name: str, note: str = "") -> None:
    previous = entry.stage
    with transaction.atomic():
        entry.stage = to
        entry.save(update_fields=["stage", "updated_at"])
        StageChange.objects.create(
            entry=entry, from_stage=previous, to_stage=to, actor=actor, actor_name=actor_name, note=note[:300]
        )
        log_event(
            EventType.PIPELINE_STAGE_CHANGED,
            actor_id=str(actor.pk) if actor else SYSTEM_ACTOR,
            entity_id=str(entry.pk),
            payload={"from_stage": previous, "to_stage": to},
        )
        if to == Stage.HIRED:
            log_event(
                EventType.HIRED, actor_id=str(actor.pk) if actor else SYSTEM_ACTOR, entity_id=str(entry.pk), payload={}
            )
    notify(
        [entry.engineer_id],
        kind="recruitment",
        title=f"Recruitment update: {LABEL[to]}",
        body=f"{entry.company.legal_name} updated your application status.",
        link="/recruitment",
    )


def upsert_from_challenge(engineer: User, challenge: Challenge, target: str, note: str = "") -> PipelineEntry | None:
    """Automatic candidate progress from quiz passes and accepted work; only for recruitment-opportunity challenges."""
    if not challenge.recruitment_opportunity:
        return None
    entry = PipelineEntry.objects.filter(company=challenge.company, engineer=engineer).first()
    if entry is None:
        with transaction.atomic():
            entry = PipelineEntry.objects.create(
                company=challenge.company, engineer=engineer, challenge=challenge, stage=target, notes=note
            )
            StageChange.objects.create(
                entry=entry,
                from_stage="",
                to_stage=target,
                actor=None,
                actor_name=SYSTEM_ACTOR,
                note=f"Automatic: {challenge.title}",
            )
            log_event(
                EventType.PIPELINE_STAGE_CHANGED,
                actor_id=SYSTEM_ACTOR,
                entity_id=str(entry.pk),
                payload={"from_stage": "", "to_stage": target},
            )
        new_candidate = True
    else:
        new_candidate = False
        advanced = rules.auto_advance(entry.stage, target)
        if advanced == entry.stage:
            return entry
        _set_stage(entry, advanced, None, SYSTEM_ACTOR, f"Automatic: {challenge.title}")
    title = "New qualified candidate" if target == Stage.QUALIFIED else "Challenge completed"
    if target == Stage.CHALLENGE_COMPLETED and note:
        title = "Interview recommended"
    if new_candidate or target != Stage.QUALIFIED:
        notify(
            [
                u.pk
                for u in company_recruiters(challenge.company)
                if u.groups.filter(name=Role.RECRUITER.value).exists()
            ],
            kind="recruitment",
            title=title,
            body=f"{engineer.name} — {challenge.title}",
            link="/recruiter/pipeline",
        )
    return entry


def add_from_talent_pool(
    recruiter: User, company: Company, engineer: User, stage: str = Stage.SHORTLISTED
) -> PipelineEntry:
    require_recruiter(recruiter, company)
    if not has_role(engineer, Role.ENGINEER):
        raise bad_request("Only engineer accounts can be added to a pipeline.", "validation")
    if PipelineEntry.objects.filter(company=company, engineer=engineer).exists():
        raise conflict("Candidate is already in your pipeline.", "already_in_pipeline")
    if stage not in (Stage.QUALIFIED, Stage.SHORTLISTED):
        raise bad_request("A candidate can join the pipeline as qualified or shortlisted.", "validation")
    with transaction.atomic():
        entry = PipelineEntry.objects.create(
            company=company, engineer=engineer, stage=stage, notes="Added from talent pool."
        )
        StageChange.objects.create(
            entry=entry, from_stage="", to_stage=stage, actor=recruiter, actor_name=recruiter.name
        )
        log_event(
            EventType.PIPELINE_STAGE_CHANGED,
            actor_id=str(recruiter.pk),
            entity_id=str(entry.pk),
            payload={"from_stage": "", "to_stage": stage},
        )
    notify(
        [engineer.pk],
        kind="recruitment",
        title=f"{LABEL[stage]} by {company.legal_name}",
        body=f"{company.legal_name} added you to their recruitment pipeline.",
        link="/recruitment",
    )
    return entry


def move_stage(recruiter: User, entry: PipelineEntry, target: str, note: str = "") -> PipelineEntry:
    require_recruiter(recruiter, entry.company)
    if target not in Stage.values:
        raise bad_request("stage: unknown value", "validation")
    error = rules.move_error(entry.stage, target)
    if error:
        raise conflict(error, "invalid_transition")
    if target == Stage.HIRED and not Offer.objects.filter(entry=entry).exists():
        raise conflict("Create an offer before marking the candidate hired.", "no_offer")
    _set_stage(entry, target, recruiter, recruiter.name, note)
    return entry


def shortlist(recruiter: User, entry: PipelineEntry) -> PipelineEntry:
    require_recruiter(recruiter, entry.company)
    error = rules.move_error(entry.stage, Stage.SHORTLISTED)
    if error:
        raise conflict(error, "invalid_transition")
    _set_stage(entry, Stage.SHORTLISTED, recruiter, recruiter.name)
    notify(
        [entry.engineer_id],
        kind="recruitment",
        title=f"Shortlisted by {entry.company.legal_name}",
        body="A recruiter shortlisted you based on your verified work.",
        link="/recruitment",
    )
    return entry


def create_offer(recruiter: User, entry: PipelineEntry, note: str) -> Offer:
    require_recruiter(recruiter, entry.company)
    if entry.stage != Stage.OFFER:
        raise conflict("Move the candidate to the offer stage before creating an offer.", "invalid_transition")
    return Offer.objects.create(entry=entry, created_by=recruiter, note=note[:2000])


def invite(recruiter: User, entry: PipelineEntry, scheduled_at: datetime, fmt: str, message: str) -> Invitation:
    require_recruiter(recruiter, entry.company)
    if entry.stage in rules.INACTIVE:
        raise conflict("This candidate is no longer active in the pipeline.", "inactive")
    if Invitation.objects.filter(entry=entry, status=Invitation.Status.PENDING).exists():
        raise conflict("An invitation is already pending for this candidate.", "already_pending")
    if scheduled_at <= timezone.now():
        raise bad_request("Choose a future interview date.", "validation")
    with transaction.atomic():
        if entry.stage in (Stage.QUALIFIED, Stage.CHALLENGE_COMPLETED):
            _set_stage(entry, Stage.SHORTLISTED, recruiter, recruiter.name, "Shortlisted when inviting to interview")
        invitation = Invitation.objects.create(
            entry=entry,
            recruiter=recruiter,
            recruiter_name=recruiter.name,
            scheduled_at=scheduled_at,
            format=fmt,
            message=message,
        )
    notify(
        [entry.engineer_id],
        kind="interview",
        title=f"Interview invitation from {entry.company.legal_name}",
        body=message[:120] or "You have a new interview invitation.",
        link="/recruitment",
    )
    return invitation


def respond(engineer: User, invitation: Invitation, accept: bool) -> Invitation:
    if invitation.entry.engineer_id != engineer.pk:
        raise not_found("Invitation not found for this account.")
    if invitation.status != Invitation.Status.PENDING:
        raise conflict("You already responded to this invitation.", "already_responded")
    entry = invitation.entry
    with transaction.atomic():
        invitation.status = Invitation.Status.ACCEPTED if accept else Invitation.Status.DECLINED
        invitation.responded_at = timezone.now()
        invitation.save(update_fields=["status", "responded_at"])
        if accept:
            _set_stage(entry, Stage.INTERVIEW, engineer, engineer.name, "Invitation accepted")
        else:
            entry.notes = "\n".join(part for part in [entry.notes, "Candidate declined interview invitation."] if part)
            entry.save(update_fields=["notes", "updated_at"])
    verb = "accepted" if accept else "declined"
    notify(
        [u.pk for u in company_recruiters(entry.company)],
        kind="interview",
        title="Interview invitation accepted" if accept else "Interview invitation declined",
        body=f"{engineer.name} {verb} the interview on {invitation.scheduled_at:%d %b %Y}.",
        link="/recruiter/pipeline",
    )
    return invitation


def invitation_for(engineer: User, invitation_id: int) -> Invitation:
    invitation = Invitation.objects.select_related("entry__company", "entry__engineer").filter(pk=invitation_id).first()
    if invitation is None or invitation.entry.engineer_id != engineer.pk:
        raise not_found("Invitation not found for this account.")
    return invitation


def history(entry: PipelineEntry) -> list[dict[str, Any]]:
    return [
        {"from_stage": h.from_stage, "to_stage": h.to_stage, "actor_name": h.actor_name, "note": h.note, "at": h.at}
        for h in entry.history.all()
    ]
