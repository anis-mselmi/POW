from django.http import HttpRequest
from ninja import Query, Router

from accounts.models import User
from accounts.permissions import current_user
from companies.models import Company
from core.errors import bad_request, not_found
from quizzes.models import QuizAttempt

from . import services
from .models import Application, Challenge, SavedChallenge
from .schemas import (
    CATEGORY_VALUES,
    DIFFICULTY_VALUES,
    ApplyIn,
    ApplyOut,
    ChallengeCardOut,
    ChallengeDetailOut,
    ChallengeListQuery,
    CompanyPublicOut,
    CompanyRef,
    CompensationOut,
    MilestoneOut,
    MyStateOut,
    QuizSummaryOut,
    SavedIdsOut,
    SaveIn,
    SaveOut,
)
from .services import ChallengeFilters

router = Router(tags=["challenges"])


def _csv(value: str) -> tuple[str, ...]:
    return tuple(item.strip() for item in value.split(",") if item.strip())


def card(challenge: Challenge) -> ChallengeCardOut:
    return ChallengeCardOut(
        id=challenge.pk,
        title=challenge.title,
        summary=challenge.summary,
        company=CompanyRef(
            id=challenge.company_id,
            name=challenge.company.legal_name,
            verified=challenge.company.status == Company.Status.VERIFIED,
            synthetic=challenge.company.owner.is_synthetic,
        ),
        field=challenge.field,
        category=challenge.category,
        difficulty=challenge.difficulty,
        technologies=list(challenge.technologies),
        estimated_hours=challenge.estimated_hours,
        max_effort_hours=challenge.max_effort_hours,
        compensation=CompensationOut(
            type=challenge.compensation_type,
            amount=challenge.compensation_amount,
            currency=challenge.compensation_currency,
        ),
        deadline=challenge.deadline,
        recruitment_opportunity=challenge.recruitment_opportunity,
        status=challenge.status,
        applicants=_applicants(challenge),
    )


def _applicants(challenge: Challenge) -> int:
    annotated = getattr(challenge, "applicant_count", None)
    return annotated if annotated is not None else challenge.applications.count()


def _my_state(challenge: Challenge, user: User) -> MyStateOut:
    state = services.engineer_state(challenge, user)
    best = (
        QuizAttempt.objects.filter(challenge=challenge, engineer=user, submitted_at__isnull=False)
        .order_by("-score")
        .values_list("score", flat=True)
        .first()
    )
    return MyStateOut(
        stage=state.stage,
        applied=state.application is not None,
        application_status=state.application.status if state.application else None,
        attempts=state.attempts,
        passed=state.passed,
        best_score=best,
        attempts_remaining=state.retake.remaining,
        retake_reason=state.retake.reason,
        can_apply=state.can_apply,
        can_take_quiz=state.can_take_quiz,
        can_enter_workspace=state.can_enter_workspace,
        is_open=state.is_open,
    )


def detail(challenge: Challenge, user: User) -> ChallengeDetailOut:
    bank = challenge.quiz
    base = card(challenge).model_dump()
    is_engineer = user.groups.filter(name="engineer").exists()
    return ChallengeDetailOut(
        **base,
        description=challenge.description,
        requirements=list(challenge.requirements),
        evaluation_criteria=list(challenge.evaluation_criteria),
        submission_instructions=list(challenge.submission_instructions),
        milestones=[MilestoneOut(position=m.position, title=m.title) for m in challenge.milestones.all()],
        reference_repo=challenge.reference_repo,
        reference_figma=challenge.reference_figma,
        quiz=QuizSummaryOut(
            quiz_id=bank.pk,
            topic=bank.topic,
            time_limit_seconds=bank.time_limit_seconds,
            passing_score=bank.passing_score,
            max_attempts=bank.max_attempts,
            question_count=bank.questions.count(),
        ),
        my_state=_my_state(challenge, user) if is_engineer else None,
        can_edit=services.can_manage(user, challenge),
    )


@router.get("", response=list[ChallengeCardOut], summary="Marketplace: published challenges with filters and sort")
def list_challenges(request: HttpRequest, filters: Query[ChallengeListQuery]) -> list[ChallengeCardOut]:
    user = current_user(request)
    difficulties = _csv(filters.difficulty)
    categories = _csv(filters.category)
    if any(d not in DIFFICULTY_VALUES for d in difficulties):
        raise bad_request("difficulty: unknown value", "validation")
    if any(c not in CATEGORY_VALUES for c in categories):
        raise bad_request("category: unknown value", "validation")
    parsed = ChallengeFilters(
        query=filters.q,
        technologies=_csv(filters.technologies),
        difficulties=difficulties,
        categories=categories,
        compensation=filters.compensation,
        hiring_only=filters.hiring_only,
        saved_only=filters.saved_only,
        sort=filters.sort,
    )
    queryset = services.published_queryset()
    queryset = services.apply_filters(queryset, parsed, user)
    queryset = services.sorted_queryset(queryset.distinct(), parsed.sort)
    return [card(c) for c in queryset]


@router.get("/saved", response=SavedIdsOut, summary="Challenge ids saved by the current user")
def saved_ids(request: HttpRequest) -> SavedIdsOut:
    user = current_user(request)
    return SavedIdsOut(ids=list(SavedChallenge.objects.filter(user=user).values_list("challenge_id", flat=True)))


@router.get("/{challenge_id}", response=ChallengeDetailOut, summary="Challenge details for the current user")
def get_challenge(request: HttpRequest, challenge_id: int) -> ChallengeDetailOut:
    user = current_user(request)
    challenge = Challenge.objects.select_related("company__owner", "quiz").filter(pk=challenge_id).first()
    if challenge is None or not services.viewable_by(user, challenge):
        raise not_found("Challenge not found")
    if challenge.status == Challenge.Status.PUBLISHED and user.groups.filter(name="engineer").exists():
        services.record_view(user, challenge, source="detail")
    return detail(challenge, user)


@router.put("/{challenge_id}/saved", response=SaveOut, summary="Save or unsave a challenge")
def set_saved(request: HttpRequest, challenge_id: int, payload: SaveIn) -> SaveOut:
    user = current_user(request)
    challenge = Challenge.objects.filter(pk=challenge_id, status=Challenge.Status.PUBLISHED).first()
    if challenge is None:
        raise not_found("Challenge not found")
    saved = services.set_saved(user, challenge, payload.saved)
    return SaveOut(challenge_id=challenge.pk, saved=saved)


@router.post("/{challenge_id}/apply", response=ApplyOut, summary="Apply to a published challenge")
def apply(request: HttpRequest, challenge_id: int, payload: ApplyIn) -> ApplyOut:
    user = current_user(request)
    challenge = Challenge.objects.filter(pk=challenge_id, status=Challenge.Status.PUBLISHED).first()
    if challenge is None:
        raise not_found("Challenge not found")
    application: Application = services.apply_to_challenge(
        user, challenge, payload.motivation.strip(), session_id=payload.session_id
    )
    return ApplyOut(challenge_id=challenge.pk, status=application.status)


companies_router = Router(tags=["companies"])


@companies_router.get("/{company_id}", response=CompanyPublicOut, summary="Public company profile with open challenges")
def company_profile(request: HttpRequest, company_id: int) -> CompanyPublicOut:
    current_user(request)
    company = Company.objects.select_related("owner").filter(pk=company_id).first()
    if company is None:
        raise not_found("Company not found")
    open_challenges = services.published_queryset().filter(company=company).order_by("deadline")
    return CompanyPublicOut(
        id=company.pk,
        name=company.legal_name,
        verified=company.status == Company.Status.VERIFIED,
        synthetic=company.owner.is_synthetic,
        website=company.website,
        location=company.address,
        industry=company.industry,
        size_label=company.size_label,
        description=company.description,
        founded_year=company.founded_year,
        challenges=[card(c) for c in open_challenges],
    )
