from datetime import datetime
from typing import Any

from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from accounts.permissions import current_user
from challenges.models import Challenge
from core.errors import not_found

from . import services as quiz_services
from .models import QuizAttempt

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


@router.get("/{challenge_id}/quiz", summary="Quiz questions for an applied engineer (no answers)")
def get_quiz(request: HttpRequest, challenge_id: int) -> dict[str, Any]:
    user = current_user(request)
    challenge = (
        Challenge.objects.select_related("quiz").filter(pk=challenge_id, status=Challenge.Status.PUBLISHED).first()
    )
    if challenge is None:
        raise not_found("Challenge not found")
    quiz_services.require_engineer_application(user, challenge)
    return quiz_services.quiz_payload(challenge)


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
