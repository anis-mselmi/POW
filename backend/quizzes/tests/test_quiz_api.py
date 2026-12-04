import json
from datetime import datetime, timedelta
from typing import Any
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.test import Client
from django.utils import timezone
from pow_ml.events import EventType

from challenges.models import Application, Challenge
from events.models import Event
from quizzes.models import Question, QuizAttempt
from tests.factories import ChallengeFactory, engineer

pytestmark = pytest.mark.django_db


@pytest.fixture
def banks() -> None:
    call_command("seed_quizzes")


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def applied(user: Any, challenge: Challenge) -> None:
    Application.objects.create(challenge=challenge, engineer=user)


def answers_for(challenge: Challenge, correct: bool, time_ms: int = 1500) -> list[dict[str, Any]]:
    questions = Question.objects.filter(bank=challenge.quiz)
    payload = []
    for q in questions:
        selected = list(q.correct) if correct else ["zz-wrong"]
        payload.append({"question_id": q.pk, "selected": selected, "time_ms": time_ms})
    return payload


def submit(client: Client, attempt_id: int, answers: list[dict[str, Any]]) -> Any:
    return client.post(
        f"/api/quiz-attempts/{attempt_id}/submit",
        data=json.dumps({"answers": answers}),
        content_type="application/json",
    )


def start(client: Client, challenge: Challenge) -> Any:
    return client.post(f"/api/challenges/{challenge.pk}/quiz/attempts")


def test_quiz_is_refused_without_application(banks: None) -> None:
    challenge = ChallengeFactory()
    response = as_user(engineer()).get(f"/api/challenges/{challenge.pk}/quiz")
    assert response.status_code == 403
    assert response.json()["error"] == "not_applied"


def test_quiz_payload_never_contains_answers(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    body = as_user(user).get(f"/api/challenges/{challenge.pk}/quiz").json()
    assert body["questions"]
    text = json.dumps(body)
    assert '"correct"' not in text
    assert '"explanation"' not in text
    assert body["time_limit_seconds"] == 480


def test_start_sets_server_deadline_and_resumes_open_attempt(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    now = timezone.now()
    with patch("django.utils.timezone.now", return_value=now):
        first = start(client, challenge).json()
    assert datetime.fromisoformat(first["deadline_at"]) - datetime.fromisoformat(first["started_at"]) == timedelta(
        seconds=480
    )
    with patch("django.utils.timezone.now", return_value=now + timedelta(minutes=2)):
        resumed = start(client, challenge).json()
    assert resumed["id"] == first["id"]
    assert QuizAttempt.objects.count() == 1


def test_passing_attempt_qualifies_and_logs_events(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    attempt_id = start(client, challenge).json()["id"]
    result = submit(client, attempt_id, answers_for(challenge, correct=True)).json()
    assert result["passed"] is True
    assert result["score"] == 100
    assert Application.objects.get(challenge=challenge, engineer=user).status == "qualified"
    total = Question.objects.filter(bank=challenge.quiz).count()
    assert Event.objects.filter(type=EventType.QUIZ_ANSWER.value).count() == total
    completed = Event.objects.get(type=EventType.QUIZ_COMPLETED.value)
    assert completed.payload == {"quiz_id": "quiz-java", "questions": total, "pass_rate": 1.0}


def test_failing_attempt_keeps_applied_state_and_counts_attempt(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    attempt_id = start(client, challenge).json()["id"]
    result = submit(client, attempt_id, answers_for(challenge, correct=False)).json()
    assert result["passed"] is False
    assert result["score"] == 0
    assert Application.objects.get(challenge=challenge, engineer=user).status == "applied"
    state = client.get(f"/api/challenges/{challenge.pk}").json()["my_state"]
    assert state["stage"] == "quiz-failed"
    assert state["attempts_remaining"] == 2


def test_third_failure_locks_out_further_attempts(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    for _ in range(3):
        attempt_id = start(client, challenge).json()["id"]
        submit(client, attempt_id, answers_for(challenge, correct=False))
    response = start(client, challenge)
    assert response.status_code == 409
    assert response.json()["error"] == "no_attempts_left"
    state = client.get(f"/api/challenges/{challenge.pk}").json()["my_state"]
    assert state["stage"] == "locked-out"


def test_submission_after_deadline_is_rejected_and_counts_as_timed_out(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    started_at = timezone.now()
    with patch("django.utils.timezone.now", return_value=started_at):
        attempt_id = start(client, challenge).json()["id"]
    late = started_at + timedelta(seconds=481)
    with patch("django.utils.timezone.now", return_value=late):
        response = submit(client, attempt_id, answers_for(challenge, correct=True))
    assert response.status_code == 409
    assert response.json()["error"] == "time_expired"
    attempt = QuizAttempt.objects.get(pk=attempt_id)
    assert attempt.timed_out is True
    assert attempt.passed is False
    assert attempt.score == 0
    assert Event.objects.filter(type=EventType.QUIZ_ANSWER.value).count() == 0


def test_expired_open_attempt_is_finalised_on_next_start(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    started_at = timezone.now()
    with patch("django.utils.timezone.now", return_value=started_at):
        start(client, challenge)
    with patch("django.utils.timezone.now", return_value=started_at + timedelta(minutes=30)):
        fresh = start(client, challenge).json()
    assert QuizAttempt.objects.filter(timed_out=True).count() == 1
    assert fresh["submitted"] is False
    assert QuizAttempt.objects.count() == 2


def test_resubmitting_is_a_conflict(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    attempt_id = start(client, challenge).json()["id"]
    submit(client, attempt_id, answers_for(challenge, correct=True))
    again = submit(client, attempt_id, answers_for(challenge, correct=True))
    assert again.status_code == 409
    assert again.json()["error"] == "already_submitted"


def test_unknown_and_duplicate_answers_are_rejected(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    attempt_id = start(client, challenge).json()["id"]
    unknown = submit(client, attempt_id, [{"question_id": "not-a-question", "selected": ["a"], "time_ms": 1}])
    assert unknown.status_code == 400
    first = answers_for(challenge, correct=True)[0]
    duplicate = submit(client, attempt_id, [first, first])
    assert duplicate.status_code == 400


def test_another_engineer_cannot_submit_someone_elses_attempt(banks: None) -> None:
    owner = engineer()
    other = engineer()
    challenge = ChallengeFactory()
    applied(owner, challenge)
    applied(other, challenge)
    attempt_id = start(as_user(owner), challenge).json()["id"]
    response = submit(as_user(other), attempt_id, answers_for(challenge, correct=True))
    assert response.status_code == 403


def test_closed_challenge_cannot_start_an_attempt(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory(deadline=timezone.now() + timedelta(days=1))
    applied(user, challenge)
    challenge.deadline = timezone.now() - timedelta(minutes=1)
    challenge.save()
    response = start(as_user(user), challenge)
    assert response.status_code == 409
    assert response.json()["error"] == "closed"


def test_draft_challenge_quiz_is_not_found(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory(status=Challenge.Status.DRAFT)
    applied(user, challenge)
    assert as_user(user).get(f"/api/challenges/{challenge.pk}/quiz").status_code == 404


def test_attempts_list_and_review_hide_answers_until_the_quiz_is_final(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    first = start(client, challenge).json()["id"]
    submit(client, first, answers_for(challenge, correct=False))
    attempts = client.get(f"/api/challenges/{challenge.pk}/quiz/attempts").json()
    assert [a["id"] for a in attempts] == [first] and attempts[0]["passed"] is False
    review = client.get(f"/api/quiz-attempts/{first}/review").json()
    assert review["final"] is False
    assert all(q["correct_options"] is None and q["explanation"] is None for q in review["questions"])
    assert all(q["answered_correctly"] is False and q["selected"] for q in review["questions"])
    second = start(client, challenge).json()["id"]
    submit(client, second, answers_for(challenge, correct=True))
    final = client.get(f"/api/quiz-attempts/{first}/review").json()
    assert final["final"] is True
    assert all(q["correct_options"] for q in final["questions"])


def test_review_is_private_and_needs_a_submitted_attempt(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    applied(user, challenge)
    client = as_user(user)
    attempt = start(client, challenge).json()["id"]
    assert client.get(f"/api/quiz-attempts/{attempt}/review").status_code == 404
    submit(client, attempt, answers_for(challenge, correct=True))
    assert as_user(engineer()).get(f"/api/quiz-attempts/{attempt}/review").status_code == 404
    quiz = client.get(f"/api/challenges/{challenge.pk}/quiz").json()
    assert all("correct" not in q and "explanation" not in q for q in quiz["questions"])
    assert quiz["description"] is not None
