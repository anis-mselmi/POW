from django.db.models import Count, Q
from django.http import HttpRequest
from ninja import Router

from accounts.permissions import require_roles
from accounts.roles import Role
from companies.models import Company
from companies.permissions import owned_company
from core.errors import bad_request, not_found

from . import services
from .api import detail
from .models import Challenge
from .overview import company_overview
from .schemas import ChallengeDetailOut, ChallengeIn, CompanyOverviewOut, OwnChallengeOut
from .services import ChallengeData

router = Router(tags=["company challenges"])
overview_router = Router(tags=["company challenges"])


def _owner_company(request: HttpRequest) -> Company:
    user = require_roles(request, [Role.COMPANY])
    company = owned_company(user)
    if company is None:
        raise bad_request("Save company details first", "company_required")
    return company


def _own_challenge(request: HttpRequest, challenge_id: int) -> Challenge:
    company = _owner_company(request)
    challenge = (
        Challenge.objects.select_related("company__owner", "quiz").filter(pk=challenge_id, company=company).first()
    )
    if challenge is None:
        raise not_found("Challenge not found")
    return challenge


def _data(payload: ChallengeIn) -> ChallengeData:
    if payload.deadline.tzinfo is None:
        raise bad_request("deadline: must include a timezone", "validation")
    return ChallengeData(
        title=payload.title.strip(),
        summary=payload.summary.strip(),
        description=payload.description.strip(),
        field=payload.field,
        category=payload.category,
        difficulty=payload.difficulty,
        technologies=[t.strip() for t in payload.technologies if t.strip()],
        estimated_hours=payload.estimated_hours,
        max_effort_hours=payload.max_effort_hours,
        compensation_type=payload.compensation_type,
        compensation_amount=payload.compensation_amount,
        compensation_currency=payload.compensation_currency,
        deadline=payload.deadline,
        quiz_id=payload.quiz_id,
        requirements=[r.strip() for r in payload.requirements if r.strip()],
        evaluation_criteria=[c.strip() for c in payload.evaluation_criteria if c.strip()],
        submission_instructions=[s.strip() for s in payload.submission_instructions if s.strip()],
        milestones=[m.strip() for m in payload.milestones if m.strip()],
        reference_repo=payload.reference_repo.strip(),
        reference_figma=payload.reference_figma.strip(),
        recruitment_opportunity=payload.recruitment_opportunity,
    )


@router.get("", response=list[OwnChallengeOut], summary="All challenges of the owning company")
def list_own(request: HttpRequest) -> list[OwnChallengeOut]:
    company = _owner_company(request)
    rows = Challenge.objects.filter(company=company).annotate(
        applicant_count=Count("applications", distinct=True),
        submission_count=Count("submissions", filter=~Q(submissions__status="draft"), distinct=True),
    )
    return [
        OwnChallengeOut(
            id=c.pk,
            title=c.title,
            status=c.status,
            deadline=c.deadline,
            category=c.category,
            field=c.field,
            difficulty=c.difficulty,
            technologies=list(c.technologies),
            applicants=c.applicant_count,
            submissions=c.submission_count,
            updated_at=c.updated_at,
        )
        for c in rows.order_by("-updated_at")
    ]


@overview_router.get("/overview", response=CompanyOverviewOut, summary="Company dashboard figures")
def overview(request: HttpRequest) -> CompanyOverviewOut:
    company = _owner_company(request)
    return CompanyOverviewOut(company_name=company.legal_name, **company_overview(company))


@router.post("", response={200: ChallengeDetailOut}, summary="Create a challenge as draft or publish it")
def create(request: HttpRequest, payload: ChallengeIn) -> ChallengeDetailOut:
    user = require_roles(request, [Role.COMPANY])
    company = owned_company(user)
    if company is None:
        raise bad_request("Save company details first", "company_required")
    challenge = services.create_challenge(user, company, _data(payload), payload.publish)
    if payload.publish:
        services.record_risk(challenge)
    return detail(challenge, user)


@router.put("/{challenge_id}", response=ChallengeDetailOut, summary="Edit a challenge")
def update(request: HttpRequest, challenge_id: int, payload: ChallengeIn) -> ChallengeDetailOut:
    user = require_roles(request, [Role.COMPANY])
    challenge = _own_challenge(request, challenge_id)
    challenge = services.update_challenge(challenge, _data(payload), payload.publish)
    if payload.publish:
        services.record_risk(challenge)
    return detail(challenge, user)


@router.post("/{challenge_id}/publish", response=ChallengeDetailOut, summary="Publish a challenge")
def publish(request: HttpRequest, challenge_id: int) -> ChallengeDetailOut:
    user = require_roles(request, [Role.COMPANY])
    challenge = services.set_status(_own_challenge(request, challenge_id), Challenge.Status.PUBLISHED)
    services.record_risk(challenge)
    return detail(challenge, user)


@router.post("/{challenge_id}/archive", response=ChallengeDetailOut, summary="Archive a challenge")
def archive(request: HttpRequest, challenge_id: int) -> ChallengeDetailOut:
    user = require_roles(request, [Role.COMPANY])
    challenge = services.set_status(_own_challenge(request, challenge_id), Challenge.Status.ARCHIVED)
    return detail(challenge, user)


@router.post("/{challenge_id}/restore", response=ChallengeDetailOut, summary="Restore an archived challenge to draft")
def restore(request: HttpRequest, challenge_id: int) -> ChallengeDetailOut:
    user = require_roles(request, [Role.COMPANY])
    challenge = services.set_status(_own_challenge(request, challenge_id), Challenge.Status.DRAFT)
    return detail(challenge, user)
