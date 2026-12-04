from datetime import datetime

from django.db.models import Count
from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from accounts.permissions import current_user
from challenges.models import Challenge
from challenges.services import engineer_state
from core.errors import not_found

from . import services as quiz_services
from .models import Question, QuizAnswer, QuizAttempt, QuizBank

router = Router(tags=["quizzes"])
attempts_router = Router(tags=["quizzes"])


class AnswerIn(Schema):
    question_id: str = Field(min_length=1, max_length=80)
    selected: list[str] = Field(default_factory=list, max_length=10)
    time_ms: int = Field(ge=0, le=3_600_000)


class SubmitIn(Schema):
    answers: list[AnswerIn] = Field(default_factory=list, max_length=200)


class AttemptOut(Schema):
    id: int
    challenge_id: int
    started_at: datetime
    deadline_at: datetime
    submitted: bool


class OptionOut(Schema):
    id: str
    text: str


class QuestionOut(Schema):
    id: str
    type: str
    prompt: str
    code: str
    options: list[OptionOut]


class QuizOut(Schema):
    quiz_id: str
    topic: str
    title: str
    description: str
    time_limit_seconds: int
    passing_score: int
    max_attempts: int
    questions: list[QuestionOut]


class AttemptSummaryOut(Schema):
    id: int
    started_at: datetime
    deadline_at: datetime
    submitted_at: datetime | None
    score: int | None
    correct_count: int
    total: int
    passed: bool
    timed_out: bool


class ReviewQuestionOut(QuestionOut):
    selected: list[str]
    answered_correctly: bool
    correct_options: list[str] | None
    explanation: str | None


class ReviewOut(Schema):
    attempt: AttemptSummaryOut
    final: bool
    questions: list[ReviewQuestionOut]


class ResultOut(Schema):
    attempt_id: int
    score: int | None
    correct_count: int
    total: int
    passed: bool
    timed_out: bool


def _attempt_out(attempt: QuizAttempt) -> AttemptOut:
    return AttemptOut(
        id=attempt.pk,
        challenge_id=attempt.challenge_id,
        started_at=attempt.started_at,
        deadline_at=attempt.deadline_at,
        submitted=attempt.submitted_at is not None,
    )


def _result_out(attempt: QuizAttempt) -> ResultOut:
    return ResultOut(
        attempt_id=attempt.pk,
        score=attempt.score,
        correct_count=attempt.correct_count,
        total=attempt.total,
        passed=attempt.passed,
        timed_out=attempt.timed_out,
    )


def _summary(attempt: QuizAttempt) -> AttemptSummaryOut:
    return AttemptSummaryOut(
        id=attempt.pk,
        started_at=attempt.started_at,
        deadline_at=attempt.deadline_at,
        submitted_at=attempt.submitted_at,
        score=attempt.score,
        correct_count=attempt.correct_count,
        total=attempt.total,
        passed=attempt.passed,
        timed_out=attempt.timed_out,
    )


@router.get("/{challenge_id}/quiz", response=QuizOut, summary="Quiz questions for an applied engineer (no answers)")
def get_quiz(request: HttpRequest, challenge_id: int) -> QuizOut:
    user = current_user(request)
    challenge = (
        Challenge.objects.select_related("quiz").filter(pk=challenge_id, status=Challenge.Status.PUBLISHED).first()
    )
    if challenge is None:
        raise not_found("Challenge not found")
    quiz_services.require_engineer_application(user, challenge)
    return QuizOut(**quiz_services.quiz_payload(challenge))


@router.get(
    "/{challenge_id}/quiz/attempts",
    response=list[AttemptSummaryOut],
    summary="The current engineer's attempts, oldest first",
)
def my_attempts(request: HttpRequest, challenge_id: int) -> list[AttemptSummaryOut]:
    user = current_user(request)
    attempts = QuizAttempt.objects.filter(challenge_id=challenge_id, engineer=user).order_by("started_at")
    return [_summary(a) for a in attempts]


@router.post("/{challenge_id}/quiz/attempts", response=AttemptOut, summary="Start or resume an attempt (server clock)")
def start_attempt(request: HttpRequest, challenge_id: int) -> AttemptOut:
    user = current_user(request)
    challenge = (
        Challenge.objects.select_related("quiz").filter(pk=challenge_id, status=Challenge.Status.PUBLISHED).first()
    )
    if challenge is None:
        raise not_found("Challenge not found")
    return _attempt_out(quiz_services.start_attempt(user, challenge))


@attempts_router.post("/{attempt_id}/submit", response=ResultOut, summary="Submit answers; rejected after the deadline")
def submit(request: HttpRequest, attempt_id: int, payload: SubmitIn) -> ResultOut:
    user = current_user(request)
    attempt = QuizAttempt.objects.select_related("bank").filter(pk=attempt_id).first()
    if attempt is None:
        raise not_found("Attempt not found")
    answers = [quiz_services.AnswerIn(a.question_id, list(a.selected), a.time_ms) for a in payload.answers]
    attempt = quiz_services.submit_attempt(user, attempt, answers)
    return _result_out(attempt)


@attempts_router.get(
    "/{attempt_id}/review", response=ReviewOut, summary="Own answers; correct options once the quiz is final"
)
def review(request: HttpRequest, attempt_id: int) -> ReviewOut:
    """Correct options and explanations are shown only when the engineer passed or has no attempts left, so a retake
    cannot reuse them."""
    user = current_user(request)
    attempt = QuizAttempt.objects.select_related("challenge__quiz").filter(pk=attempt_id, engineer=user).first()
    if attempt is None or attempt.submitted_at is None:
        raise not_found("Attempt not found")
    state = engineer_state(attempt.challenge, user)
    final = state.passed or not state.retake.allowed
    answers = {a.question_id: a for a in QuizAnswer.objects.filter(attempt=attempt)}
    questions: list[ReviewQuestionOut] = []
    for q in Question.objects.filter(bank=attempt.bank).order_by("position"):
        answer = answers.get(q.pk)
        questions.append(
            ReviewQuestionOut(
                id=q.pk,
                type=q.type,
                prompt=q.prompt,
                code=q.code,
                options=[OptionOut(**o) for o in q.options],
                selected=list(answer.selected) if answer else [],
                answered_correctly=bool(answer and answer.correct),
                correct_options=list(q.correct) if final else None,
                explanation=q.explanation if final else None,
            )
        )
    return ReviewOut(attempt=_summary(attempt), final=final, questions=questions)


class BankOut(Schema):
    id: str
    topic: str
    title: str
    question_count: int


banks_router = Router(tags=["quizzes"])


@banks_router.get("", response=list[BankOut], summary="Qualification quiz banks a challenge can use")
def list_banks(request: HttpRequest) -> list[BankOut]:
    current_user(request)
    banks = QuizBank.objects.annotate(question_count=Count("questions")).order_by("topic")
    return [BankOut(id=b.pk, topic=b.topic, title=b.title, question_count=b.question_count) for b in banks]
