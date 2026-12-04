from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from celery import current_app
from django.db import transaction
from django.utils import timezone
from pow_ml.events import EventType

from accounts.models import User
from accounts.roles import Role, has_role
from challenges.models import Application, Challenge
from challenges.services import engineer_state, is_open
from core.errors import bad_request, conflict, forbidden
from events.services import log_event
from notifications.services import notify
from recruitment.services import upsert_from_challenge

from .grading import grade
from .models import Question, QuizAnswer, QuizAttempt


@dataclass(frozen=True)
class AnswerIn:
    question_id: str
    selected: list[str]
    time_ms: int


def require_engineer_application(engineer: User, challenge: Challenge) -> Application:
    if not has_role(engineer, Role.ENGINEER):
        raise forbidden("Switch to an engineer account to take the quiz.")
    application = Application.objects.filter(challenge=challenge, engineer=engineer).first()
    if application is None:
        raise forbidden("Apply to the challenge before taking its qualification quiz.", "not_applied")
    return application


def quiz_payload(challenge: Challenge) -> dict[str, Any]:
    bank = challenge.quiz
    questions = list(bank.questions.all())
    return {
        "quiz_id": bank.pk,
        "topic": bank.topic,
        "title": bank.title,
        "description": bank.description,
        "time_limit_seconds": bank.time_limit_seconds,
        "passing_score": bank.passing_score,
        "max_attempts": bank.max_attempts,
        "questions": [
            {
                "id": q.pk,
                "type": q.type,
                "prompt": q.prompt,
                "code": q.code,
                "options": q.options,
            }
            for q in questions
        ],
    }


def _expire(attempt: QuizAttempt) -> None:
    with transaction.atomic():
        attempt.timed_out = True
        attempt.submitted_at = attempt.deadline_at
        attempt.score = 0
        attempt.correct_count = 0
        attempt.total = attempt.bank.questions.count()
        attempt.passed = False
        attempt.save()
        log_event(
            EventType.QUIZ_COMPLETED,
            actor_id=str(attempt.engineer_id),
            entity_id=str(attempt.pk),
            payload={"quiz_id": attempt.bank_id, "questions": attempt.total, "pass_rate": 0.0},
        )


def start_attempt(engineer: User, challenge: Challenge, now: datetime | None = None) -> QuizAttempt:
    now = now or timezone.now()
    require_engineer_application(engineer, challenge)
    open_attempt = QuizAttempt.objects.filter(challenge=challenge, engineer=engineer, submitted_at__isnull=True).first()
    if open_attempt is not None:
        if open_attempt.deadline_at > now:
            return open_attempt
        _expire(open_attempt)
    state = engineer_state(challenge, engineer, now)
    if not is_open(challenge, now):
        raise conflict("This challenge is closed.", "closed")
    if not state.retake.allowed:
        raise conflict(state.retake.reason or "No attempts remaining.", "no_attempts_left")
    bank = challenge.quiz
    with transaction.atomic():
        return QuizAttempt.objects.create(
            challenge=challenge,
            bank=bank,
            engineer=engineer,
            started_at=now,
            deadline_at=now + timedelta(seconds=bank.time_limit_seconds),
        )


def submit_attempt(
    engineer: User, attempt: QuizAttempt, answers: list[AnswerIn], now: datetime | None = None
) -> QuizAttempt:
    now = now or timezone.now()
    if attempt.engineer_id != engineer.pk:
        raise forbidden("This quiz attempt belongs to another account.")
    if attempt.submitted_at is not None:
        raise conflict("This attempt was already submitted.", "already_submitted")
    if now > attempt.deadline_at:
        _expire(attempt)
        raise conflict("Time is up. Answers after the deadline are not accepted.", "time_expired")
    questions = {q.pk: q for q in Question.objects.filter(bank=attempt.bank)}
    unknown = [a.question_id for a in answers if a.question_id not in questions]
    if unknown:
        raise bad_request(f"Unknown question ids: {', '.join(sorted(unknown))}", "validation")
    seen = [a.question_id for a in answers]
    if len(seen) != len(set(seen)):
        raise bad_request("Each question may be answered only once.", "validation")
    selected_by_id = {a.question_id: a.selected for a in answers}
    result = grade(((q.pk, list(q.correct)) for q in questions.values()), selected_by_id, attempt.bank.passing_score)
    with transaction.atomic():
        correct_by_id = {r.question_id: r.correct for r in result.results}
        for answer in answers:
            question = questions[answer.question_id]
            QuizAnswer.objects.create(
                attempt=attempt,
                question=question,
                selected=answer.selected,
                correct=correct_by_id[answer.question_id],
                time_ms=answer.time_ms,
            )
            log_event(
                EventType.QUIZ_ANSWER,
                actor_id=str(engineer.pk),
                entity_id=str(attempt.pk),
                payload={
                    "question_id": question.pk,
                    "skill": question.skill,
                    "difficulty": question.difficulty,
                    "correct": correct_by_id[answer.question_id],
                    "time_ms": answer.time_ms,
                },
            )
        attempt.submitted_at = now
        attempt.score = result.score
        attempt.correct_count = result.correct_count
        attempt.total = result.total
        attempt.passed = result.passed
        attempt.save()
        if result.passed:
            Application.objects.filter(challenge=attempt.challenge, engineer=engineer).update(
                status=Application.Status.QUALIFIED
            )
        pass_rate = 0.0 if result.total == 0 else result.correct_count / result.total
        log_event(
            EventType.QUIZ_COMPLETED,
            actor_id=str(engineer.pk),
            entity_id=str(attempt.pk),
            payload={"quiz_id": attempt.bank_id, "questions": result.total, "pass_rate": pass_rate},
        )
    _after_result(engineer, attempt, result.passed, result.score)
    return attempt


def _after_result(engineer: User, attempt: QuizAttempt, passed: bool, score: int) -> None:
    transaction.on_commit(lambda: current_app.send_task("ai.tasks.refresh_skill_levels", args=[engineer.pk]))
    challenge = attempt.challenge
    if passed:
        notify(
            [engineer.pk],
            kind="unlock",
            title=f"{attempt.bank.topic} qualification passed",
            body=f"You scored {score}%. The workspace for “{challenge.title}” is unlocked.",
            link=f"/workspace/{challenge.pk}",
        )
        upsert_from_challenge(engineer, challenge, "qualified")
    else:
        left = attempt.bank.max_attempts - QuizAttempt.objects.filter(challenge=challenge, engineer=engineer).count()
        notify(
            [engineer.pk],
            kind="quiz",
            title=f"{attempt.bank.topic} qualification not passed",
            body=(
                f"You scored {score}% ({attempt.bank.passing_score}% required). "
                f"{left} attempt{'' if left == 1 else 's'} left."
            ),
            link=f"/quiz/{challenge.pk}/results",
        )
