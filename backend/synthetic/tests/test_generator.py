import random
from datetime import datetime, timedelta

import pytest
from django.core.management import call_command
from django.utils import timezone
from pow_ml.events import PAYLOAD_MODELS, EventType, validate_payload

from accounts.models import EngineerProfile, User
from ai import pilot
from challenges.models import Application
from events.models import Event
from events.services import build_event
from synthetic import generator as g
from synthetic.purge import purge
from synthetic.seed import Plan, run

SMALL = Plan(engineers=40, companies=6, challenges=30, months=2, seed=1)


def assert_sessions_are_realistic() -> None:
    """Every engineer with hours has 5-20 sessions of 10-20 impressions (capped by the catalogue), and every
    application points to a session that showed it, opened before the application."""
    impressions = Event.objects.filter(type=EventType.MATCH_IMPRESSION.value)
    by_session: dict[str, list[Event]] = {}
    for event in impressions:
        by_session.setdefault(event.payload["session_id"], []).append(event)
    per_actor: dict[str, set[str]] = {}
    for session_id, rows in by_session.items():
        assert len({r.actor_id for r in rows}) == 1
        assert len(rows) <= 20
        per_actor.setdefault(rows[0].actor_id, set()).add(session_id)
    with_hours = EngineerProfile.objects.filter(availability_hours_per_week__isnull=False).count()
    assert len(per_actor) == with_hours
    assert all(5 <= len(ids) <= 20 for ids in per_actor.values())
    applications = list(Application.objects.all())
    assert applications
    for application in applications:
        rows = by_session[str(application.source_session_id)]
        shown = [r for r in rows if r.entity_id == str(application.challenge_id)]
        assert shown and shown[0].actor_id == str(application.engineer_id)
        assert shown[0].created_at <= application.applied_at


@pytest.mark.parametrize("theta", [-1.0, 0.0, 1.5])
def test_p_correct_rises_with_skill_and_falls_with_difficulty(theta: float) -> None:
    assert g.p_correct(theta, 1) > g.p_correct(theta, 4)
    assert g.p_correct(theta + 1.0, 3) > g.p_correct(theta, 3)
    assert 0.0 < g.p_correct(theta, 2) < 1.0


def test_sample_timestamp_stays_inside_the_window() -> None:
    rng = random.Random(3)
    start = datetime(2026, 6, 1, tzinfo=timezone.get_current_timezone())
    for _ in range(300):
        ts = g.sample_timestamp(rng, start, 2)
        assert start <= ts < start + timedelta(days=60) + timedelta(days=1)


def test_rubric_scores_are_steps_and_track_skill() -> None:
    rng = random.Random(7)
    low = [g.rubric_score(rng, -1.5, 0.3, 0.0, 2) for _ in range(400)]
    high = [g.rubric_score(rng, 1.5, 0.8, 0.0, 2) for _ in range(400)]
    assert all(1 <= s <= 5 for s in low + high)
    assert sum(high) / len(high) > sum(low) / len(low) + 0.8


def test_seeded_draws_are_reproducible() -> None:
    assert [g.person(random.Random(5)).full_name for _ in range(3)] == [
        g.person(random.Random(5)).full_name for _ in range(3)
    ]


@pytest.mark.django_db
def test_build_event_validates_without_saving() -> None:
    event = build_event(EventType.CHALLENGE_SAVED, actor_id="1", entity_id="2", payload={"saved": True})
    assert not Event.objects.filter(pk=event.pk).exists()
    assert validate_payload(type("E", (), {"type": EventType.CHALLENGE_SAVED, "payload": event.payload})()) is not None
    with pytest.raises(ValueError):
        build_event(EventType.CHALLENGE_SAVED, actor_id="1", entity_id="2", payload={"saved": True, "extra": 1})


@pytest.mark.django_db
def test_small_run_is_flagged_valid_and_reproducible() -> None:
    call_command("seed_quizzes")
    first = run(SMALL).counts
    assert first["engineers"] == 40
    assert User.objects.filter(is_synthetic=False).count() == 0
    assert User.objects.filter(is_synthetic=True).count() == first["users"]
    assert Event.objects.filter(is_synthetic=False).count() == 0
    types = set(Event.objects.values_list("type", flat=True))
    assert {
        "applied",
        "quiz_answer",
        "quiz_completed",
        "match_impression",
        "submission_created",
        "evaluation_submitted",
    } <= types
    for event in Event.objects.iterator():
        model = PAYLOAD_MODELS[EventType(event.type)]
        model.model_validate(event.payload)
    assert pilot.counters()["counts"]["ranking_outcomes"] == 0
    assert_sessions_are_realistic()
    assert purge()["users"] > 0
    assert User.objects.filter(is_synthetic=True).count() == 0
    assert Event.objects.count() == 0
    second = run(SMALL).counts
    assert first == second
    purge()
