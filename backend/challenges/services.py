from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db import transaction
from django.db.models import Count, Q, QuerySet
from django.utils import timezone
from pow_ml.events import EventType

from accounts.models import User
from accounts.roles import Role, has_role
from companies.permissions import company_staff_ids, owned_company
from core.errors import bad_request, conflict, forbidden
from events.models import Event
from events.services import log_event
from moderation.risk import challenge_indicators
from moderation.services import challenge_facts, record_indicators
from notifications.services import notify
from quizzes.grading import RetakeStatus, retake_status
from quizzes.models import QuizAttempt, QuizBank

from .models import Application, Challenge, Milestone, SavedChallenge

COMPENSATION_FILTERS = ("any", "paid", "gte300", "gte500", "bounty")
SORT_KEYS = ("newest", "deadline", "compensation", "applicants")


@dataclass(frozen=True)
class ChallengeFilters:
    query: str = ""
    technologies: tuple[str, ...] = ()
    difficulties: tuple[str, ...] = ()
    categories: tuple[str, ...] = ()
    compensation: str = "any"
    hiring_only: bool = False
    saved_only: bool = False
    sort: str = "newest"


@dataclass(frozen=True)
class EngineerState:
    stage: str
    application: Application | None
    attempts: int
    passed: bool
    retake: RetakeStatus
    can_apply: bool
    can_take_quiz: bool
    can_enter_workspace: bool
    is_open: bool


def is_open(challenge: Challenge, now: datetime | None = None) -> bool:
    return challenge.status == Challenge.Status.PUBLISHED and challenge.deadline > (now or timezone.now())


def engineer_state(challenge: Challenge, engineer: User, now: datetime | None = None) -> EngineerState:
    application = Application.objects.filter(challenge=challenge, engineer=engineer).first()
    attempts = list(QuizAttempt.objects.filter(challenge=challenge, engineer=engineer).order_by("started_at"))
    passed = any(a.passed for a in attempts)
    retake = retake_status(challenge.quiz.max_attempts, [a.passed for a in attempts])
    open_now = is_open(challenge, now)
    if application is None:
        stage = "not-applied"
    elif passed:
        stage = "qualified"
    elif attempts:
        stage = "quiz-failed" if retake.allowed else "locked-out"
    else:
        stage = "applied"
    return EngineerState(
        stage=stage,
        application=application,
        attempts=len(attempts),
        passed=passed,
        retake=retake,
        can_apply=application is None and open_now,
        can_take_quiz=application is not None and retake.allowed and open_now,
        can_enter_workspace=application is not None and passed,
        is_open=open_now,
    )


def published_queryset() -> QuerySet[Challenge]:
    return Challenge.objects.filter(status=Challenge.Status.PUBLISHED).select_related("company__owner", "quiz")


def apply_filters(queryset: QuerySet[Challenge], filters: ChallengeFilters, user: User) -> QuerySet[Challenge]:
    qs = queryset
    query = filters.query.strip()
    if query:
        lowered = query.lower()
        tech_ids = [
            pk for pk, techs in queryset.values_list("pk", "technologies") if any(lowered in t.lower() for t in techs)
        ]
        text_match = (
            Q(title__icontains=query)
            | Q(summary__icontains=query)
            | Q(company__legal_name__icontains=query)
            | Q(field__icontains=query)
        )
        qs = qs.filter(text_match | Q(pk__in=tech_ids))
    for technology in filters.technologies:
        qs = qs.filter(technologies__contains=[technology])
    if filters.difficulties:
        qs = qs.filter(difficulty__in=filters.difficulties)
    if filters.categories:
        qs = qs.filter(category__in=filters.categories)
    if filters.compensation == "paid":
        qs = qs.filter(compensation_type=Challenge.CompensationType.PAID)
    elif filters.compensation == "bounty":
        qs = qs.filter(compensation_type=Challenge.CompensationType.BOUNTY)
    elif filters.compensation == "gte300":
        qs = qs.exclude(compensation_type=Challenge.CompensationType.UNPAID).filter(
            compensation_amount__gte=Decimal("300")
        )
    elif filters.compensation == "gte500":
        qs = qs.exclude(compensation_type=Challenge.CompensationType.UNPAID).filter(
            compensation_amount__gte=Decimal("500")
        )
    if filters.hiring_only:
        qs = qs.filter(recruitment_opportunity=True)
    if filters.saved_only:
        qs = qs.filter(saves__user=user)
    return qs


def sorted_queryset(queryset: QuerySet[Challenge], sort: str) -> QuerySet[Challenge]:
    """Sorts and annotates applicant_count in one query, so cards never count applications row by row."""
    annotated = queryset.annotate(applicant_count=Count("applications", distinct=True))
    if sort == "deadline":
        return annotated.order_by("deadline", "id")
    if sort == "compensation":
        return annotated.order_by("-compensation_amount", "id")
    if sort == "applicants":
        return annotated.order_by("-applicant_count", "id")
    return annotated.order_by("-created_at", "id")


def can_manage(user: User, challenge: Challenge) -> bool:
    company = owned_company(user)
    return company is not None and company.pk == challenge.company_id


def viewable_by(user: User, challenge: Challenge) -> bool:
    return challenge.status == Challenge.Status.PUBLISHED or can_manage(user, challenge)


@dataclass(frozen=True)
class ChallengeData:
    title: str
    summary: str
    description: str
    field: str
    category: str
    difficulty: str
    technologies: list[str]
    estimated_hours: int
    max_effort_hours: int
    compensation_type: str
    compensation_amount: Decimal
    compensation_currency: str
    deadline: datetime
    quiz_id: str
    requirements: list[str]
    evaluation_criteria: list[str]
    submission_instructions: list[str]
    milestones: list[str]
    reference_repo: str
    reference_figma: str
    recruitment_opportunity: bool


def _apply_data(challenge: Challenge, data: ChallengeData, quiz: QuizBank) -> None:
    challenge.title = data.title
    challenge.summary = data.summary
    challenge.description = data.description
    challenge.field = data.field
    challenge.category = data.category
    challenge.difficulty = data.difficulty
    challenge.technologies = data.technologies
    challenge.estimated_hours = data.estimated_hours
    challenge.max_effort_hours = data.max_effort_hours
    challenge.compensation_type = data.compensation_type
    challenge.compensation_amount = data.compensation_amount
    challenge.compensation_currency = data.compensation_currency
    challenge.deadline = data.deadline
    challenge.quiz = quiz
    challenge.requirements = data.requirements
    challenge.evaluation_criteria = data.evaluation_criteria
    challenge.submission_instructions = data.submission_instructions
    challenge.reference_repo = data.reference_repo
    challenge.reference_figma = data.reference_figma
    challenge.recruitment_opportunity = data.recruitment_opportunity


def _replace_milestones(challenge: Challenge, titles: list[str]) -> None:
    challenge.milestones.all().delete()
    Milestone.objects.bulk_create([Milestone(challenge=challenge, position=i, title=t) for i, t in enumerate(titles)])


def _quiz(quiz_id: str) -> QuizBank:
    quiz = QuizBank.objects.filter(pk=quiz_id).first()
    if quiz is None:
        raise bad_request("Select a qualification quiz.", "validation")
    return quiz


def create_challenge(owner: User, company: Any, data: ChallengeData, publish: bool) -> Challenge:
    quiz = _quiz(data.quiz_id)
    with transaction.atomic():
        challenge = Challenge(
            company=company, created_by=owner, status=Challenge.Status.PUBLISHED if publish else Challenge.Status.DRAFT
        )
        _apply_data(challenge, data, quiz)
        challenge.save()
        _replace_milestones(challenge, data.milestones)
    return challenge


def update_challenge(challenge: Challenge, data: ChallengeData, publish: bool) -> Challenge:
    quiz = _quiz(data.quiz_id)
    with transaction.atomic():
        _apply_data(challenge, data, quiz)
        if publish:
            challenge.status = Challenge.Status.PUBLISHED
        challenge.save()
        _replace_milestones(challenge, data.milestones)
    return challenge


def set_status(challenge: Challenge, target: str) -> Challenge:
    challenge.status = target
    challenge.save(update_fields=["status", "updated_at"])
    return challenge


def shown_in_session(engineer: User, challenge: Challenge, session_id: UUID) -> bool:
    """True when this challenge was logged as a match impression for this engineer in that /matches session."""
    return Event.objects.filter(
        type=EventType.MATCH_IMPRESSION.value,
        actor_id=str(engineer.pk),
        entity_id=str(challenge.pk),
        payload__session_id=str(session_id),
    ).exists()


def apply_to_challenge(
    engineer: User, challenge: Challenge, motivation: str, session_id: UUID | None = None
) -> Application:
    """Create the application. A session id is kept only when the impression it names exists, else it is dropped."""
    if not has_role(engineer, Role.ENGINEER):
        raise forbidden("Switch to an engineer account to apply.")
    if not is_open(challenge):
        raise conflict("This challenge is not accepting applications.", "closed")
    if Application.objects.filter(challenge=challenge, engineer=engineer).exists():
        raise conflict("You already applied to this challenge.", "already_applied")
    with transaction.atomic():
        source = session_id if session_id and shown_in_session(engineer, challenge, session_id) else None
        application = Application.objects.create(
            challenge=challenge, engineer=engineer, motivation=motivation, source_session_id=source
        )
        log_event(
            EventType.APPLIED,
            actor_id=str(engineer.pk),
            entity_id=str(challenge.pk),
            payload={"challenge_id": str(challenge.pk)},
        )
    notify(
        [engineer.pk],
        kind="application",
        title="Application submitted",
        body=f"Next step: pass the qualification quiz for “{challenge.title}”.",
        link=f"/quiz/{challenge.pk}",
    )
    notify(
        company_staff_ids(challenge.company, ("owner", "recruiter")),
        kind="application",
        title="New application",
        body=f"{engineer.name} applied to “{challenge.title}”.",
        link="/company",
    )
    return application


def set_saved(user: User, challenge: Challenge, saved: bool) -> bool:
    with transaction.atomic():
        if saved:
            SavedChallenge.objects.get_or_create(challenge=challenge, user=user)
        else:
            SavedChallenge.objects.filter(challenge=challenge, user=user).delete()
        log_event(
            EventType.CHALLENGE_SAVED, actor_id=str(user.pk), entity_id=str(challenge.pk), payload={"saved": saved}
        )
    return saved


def record_view(user: User, challenge: Challenge, source: str | None) -> None:
    log_event(
        EventType.CHALLENGE_VIEWED, actor_id=str(user.pk), entity_id=str(challenge.pk), payload={"source": source}
    )


def record_risk(challenge: Challenge) -> None:
    """Record challenge-risk indicators for moderators when a challenge goes live. Never blocks publishing."""
    siblings = [
        challenge_facts(c) for c in Challenge.objects.filter(company_id=challenge.company_id).exclude(pk=challenge.pk)
    ]
    indicators = challenge_indicators(challenge_facts(challenge), siblings)
    record_indicators(indicators, subject_type="challenge", subject_id=challenge.pk, subject_user=challenge.created_by)
