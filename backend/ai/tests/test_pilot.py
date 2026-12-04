import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pyarrow.parquet as pq
import pytest
from django.core.management import call_command
from django.test import Client
from pow_ml.events import EventType

from accounts.roles import Role, grant
from ai import pilot
from challenges.models import Application
from events.models import Event
from events.services import log_event
from quizzes.models import Question, QuizAnswer, QuizAttempt
from tests.factories import ChallengeFactory, UserFactory, engineer

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _seed_banks() -> None:
    call_command("seed_quizzes")


def synthetic_engineer() -> Any:
    user = engineer()
    user.is_synthetic = True
    user.save(update_fields=["is_synthetic"])
    return user


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def test_events_from_synthetic_actors_are_flagged_by_default() -> None:
    synthetic = synthetic_engineer()
    real = engineer()
    e_synth = log_event(EventType.CHALLENGE_SAVED, actor_id=str(synthetic.pk), entity_id="1", payload={"saved": True})
    e_real = log_event(EventType.CHALLENGE_SAVED, actor_id=str(real.pk), entity_id="1", payload={"saved": True})
    assert e_synth.is_synthetic is True
    assert e_real.is_synthetic is False


def test_export_excludes_synthetic_rows_and_writes_a_manifest(tmp_path: Path) -> None:
    synthetic = synthetic_engineer()
    real = engineer()
    log_event(EventType.CHALLENGE_SAVED, actor_id=str(synthetic.pk), entity_id="1", payload={"saved": True})
    log_event(EventType.CHALLENGE_SAVED, actor_id=str(real.pk), entity_id="2", payload={"saved": False})
    out = tmp_path / "events.parquet"
    call_command("export_events", "--out", str(out))
    table = pq.read_table(out).to_pylist()
    assert [row["entity_id"] for row in table] == ["2"]
    assert all(row["is_synthetic"] is False for row in table)
    manifest = json.loads((tmp_path / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["rows"] == 1
    assert manifest["synthetic_rows"] == 0
    assert manifest["include_synthetic"] is False
    assert len(manifest["sha256"]) == 64


def test_export_can_include_synthetic_rows_when_asked(tmp_path: Path) -> None:
    synthetic = synthetic_engineer()
    log_event(EventType.CHALLENGE_SAVED, actor_id=str(synthetic.pk), entity_id="9", payload={"saved": True})
    out = tmp_path / "all.parquet"
    call_command("export_events", "--out", str(out), "--include-synthetic")
    rows = pq.read_table(out).to_pylist()
    assert len(rows) == 1 and rows[0]["is_synthetic"] is True
    assert json.loads((tmp_path / "manifest.json").read_text(encoding="utf-8"))["synthetic_rows"] == 1


def test_export_filters_by_since(tmp_path: Path) -> None:

    real = engineer()
    old = log_event(
        EventType.CHALLENGE_SAVED,
        actor_id=str(real.pk),
        entity_id="3",
        payload={"saved": True},
        created_at=datetime(2025, 1, 1, tzinfo=UTC),
    )
    recent = log_event(EventType.CHALLENGE_SAVED, actor_id=str(real.pk), entity_id="4", payload={"saved": True})
    since = (recent.created_at - timedelta(minutes=1)).isoformat()
    out = tmp_path / "since.parquet"
    call_command("export_events", "--out", str(out), "--since", since)
    assert [r["entity_id"] for r in pq.read_table(out).to_pylist()] == ["4"]
    assert Event.objects.filter(pk=old.pk).exists()


def test_funnel_counts_real_outcomes_only() -> None:
    real = engineer()
    synthetic = synthetic_engineer()
    real_challenge = ChallengeFactory()
    synth_challenge = ChallengeFactory()
    log_event(
        EventType.MATCH_IMPRESSION,
        actor_id=str(real.pk),
        entity_id=str(real_challenge.pk),
        payload={
            "position": 0,
            "score": 0.5,
            "source": "rules",
            "model_version": "rules-1",
            "feature_snapshot": {"skill_coverage": 0.5},
            "session_id": str(uuid.uuid4()),
            "surface": "engineer_matches",
        },
    )
    log_event(
        EventType.MATCH_IMPRESSION,
        actor_id=str(synthetic.pk),
        entity_id=str(synth_challenge.pk),
        payload={
            "position": 0,
            "score": 0.5,
            "source": "rules",
            "model_version": "rules-1",
            "feature_snapshot": {"skill_coverage": 0.5},
            "session_id": str(uuid.uuid4()),
            "surface": "engineer_matches",
        },
    )
    Application.objects.create(challenge=real_challenge, engineer=real)
    log_event(
        EventType.APPLIED,
        actor_id=str(real.pk),
        entity_id=str(real_challenge.pk),
        payload={"challenge_id": str(real_challenge.pk)},
    )
    funnel = pilot.funnel()
    assert (funnel.shown, funnel.applied, funnel.passed, funnel.accepted) == (1, 1, 0, 0)


def test_counters_report_gate_b_progress_and_exclude_synthetic_answers() -> None:

    challenge = ChallengeFactory()
    real = engineer()
    synthetic = synthetic_engineer()
    for who in (real, synthetic):
        attempt = QuizAttempt.objects.create(
            challenge=challenge,
            bank=challenge.quiz,
            engineer=who,
            started_at=challenge.created_at,
            deadline_at=challenge.created_at,
            passed=False,
        )
        question = Question.objects.filter(bank=challenge.quiz).first()
        assert question is not None
        QuizAnswer.objects.create(attempt=attempt, question=question, selected=[], correct=False, time_ms=10)
    counts = pilot.counters()
    assert counts["counts"]["quiz_answers"] == 1
    assert counts["gate_b"]["quiz_answers"] == {"current": 1, "target": 1000, "met": False}
    assert counts["gate_b"]["ranking_outcomes"]["target"] == 300
    assert counts["synthetic_excluded"] is True


def test_ai_data_endpoint_is_admin_only() -> None:
    assert as_user(engineer()).get("/api/ai/data").status_code == 403
    assert Client().get("/api/ai/data").status_code == 401
    admin = UserFactory()
    grant(admin, Role.ADMIN)
    body = as_user(admin).get("/api/ai/data").json()
    assert set(body) >= {"funnel", "counts", "gate_b", "synthetic_excluded"}
