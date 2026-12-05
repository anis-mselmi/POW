import json
import sys
import types
from collections.abc import Iterator
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from celery import current_app
from django.core.management import call_command
from django.test import Client
from django.test.utils import override_settings
from pow_ml.events import EventType
from pow_ml.rules import RulesPredictor
from pow_ml.schemas import EngineerIn, MatchOut, RankResult, RubricScores, ScoreResult, SkillLevels
from pow_ml.serve import load_all
from pydantic import ValidationError

from accounts.models import EngineerProfile
from accounts.roles import Role, grant
from ai import adapters, runtime, services
from ai.models import DraftScore, PredictionRun, SkillLevel
from ai.routing import routes_to_model, stable_bucket
from ai.tasks import prescore_submission_task, refresh_skill_levels_task, shadow_rank_task
from challenges.models import Application
from events.models import Event
from pow.settings import prod
from quizzes.models import Question, QuizAnswer, QuizAttempt
from submissions.evidence import Response
from submissions.models import Submission
from tests.factories import (
    ChallengeFactory,
    CompanyFactory,
    UserFactory,
    engineer,
    qualified_engineer,
    reviewer_for,
)

pytestmark = pytest.mark.django_db

EXPLANATION = "I built the ingest job with retries, idempotent writes and tests for every edge case."
PR = "https://github.com/acme/grid/pull/12"


@pytest.fixture(autouse=True)
def _seed_banks() -> None:
    call_command("seed_quizzes")


@pytest.fixture(autouse=True)
def _fresh_runtime() -> Iterator[None]:
    runtime.reset()
    yield
    runtime.reset()


@pytest.fixture(autouse=True)
def _offline() -> Iterator[None]:
    with patch(
        "submissions.evidence.default_fetch",
        side_effect=lambda url, headers: Response(status=404, headers={}, data=None),
    ):
        yield


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def with_hours(user: Any, hours: int | None = 20, difficulty: str = "intermediate") -> Any:
    EngineerProfile.objects.update_or_create(
        user=user,
        defaults={
            "headline": "Backend engineer",
            "specialization": "Backend",
            "availability_hours_per_week": hours,
            "preferred_difficulty": difficulty,
            "interests": ["Backend"],
        },
    )
    return user


def fake_model(version: str = "model-test-1") -> MagicMock:
    model = MagicMock(spec=RulesPredictor)
    model.info.return_value = {
        "name": "model",
        "version": "9",
        "model_version": version,
        "feature_schema_version": "1",
        "rank_source": "model",
    }
    model.rank.return_value = RankResult(items=[], source="model", model_version=version)
    return model


# ── pure ──────────────────────────────────────────────────────────────────────


def test_routing_is_deterministic_and_respects_percentages() -> None:
    assert stable_bucket(42) == stable_bucket(42)
    assert all(0 <= stable_bucket(i) < 100 for i in range(500))
    assert not any(routes_to_model(i, 0) for i in range(200))
    assert all(routes_to_model(i, 100) for i in range(200))
    share = sum(routes_to_model(i, 30) for i in range(3000)) / 3000
    assert 0.25 < share < 0.35


def test_measured_skill_levels_map_onto_the_contract_scale() -> None:
    assert adapters.measured_level(0.0) == 1
    assert adapters.measured_level(1.0) == 5
    assert adapters.measured_level(0.5) == 3


def test_engineer_input_has_no_demographic_fields() -> None:
    user = with_hours(engineer())
    payload = adapters.engineer_to_ai(user).model_dump()
    assert adapters.DEMOGRAPHIC_KEYS.isdisjoint(payload)
    adapters.assert_no_demographics(payload)
    with pytest.raises(ValueError):
        adapters.assert_no_demographics({**payload, "gender": "x"})


def test_engineer_without_hours_is_not_sent_to_the_predictor() -> None:
    user = with_hours(engineer(), hours=None)
    with pytest.raises(adapters.AvailabilityMissing):
        adapters.engineer_to_ai(user)


# ── runtime and fallback ──────────────────────────────────────────────────────


def test_rules_backend_never_attempts_a_model_load() -> None:
    with override_settings(AI_BACKEND="rules"):
        rt = runtime.build("rules", {})
    assert rt.backend == "rules"
    assert rt.model is None
    assert rt.model_error is None


def test_missing_model_loader_falls_back_to_rules_without_crashing(
    monkeypatch: pytest.MonkeyPatch, caplog: Any
) -> None:
    monkeypatch.setitem(sys.modules, "pow_ml.serve", None)
    with override_settings(AI_BACKEND="model"):
        rt = runtime.build("model", {"embed": None})
    assert rt.model is None
    assert rt.model_error and "no model loader" in rt.model_error
    assert "AI model backend unavailable" in caplog.text


def test_loader_exception_is_contained_and_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    module = types.ModuleType("pow_ml.serve")

    def broken(revisions: dict[str, Any], **_: Any) -> Any:
        raise RuntimeError("corrupt artifact")

    module.load_all = broken  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pow_ml.serve", module)
    rt = runtime.build("model", {})
    assert rt.model is None
    assert rt.model_error == "Model loading failed: RuntimeError"


def test_successful_loader_is_used_for_routed_traffic(monkeypatch: pytest.MonkeyPatch) -> None:
    module = types.ModuleType("pow_ml.serve")
    predictor = fake_model()
    module.load_all = lambda revisions, **_: predictor  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pow_ml.serve", module)
    runtime.reset()
    with override_settings(AI_BACKEND="model", AI_MODEL_TRAFFIC_PERCENT=100):
        user = with_hours(engineer())
        serving = services.serving_for(user.pk)
    assert serving.source == "model"
    assert serving.model_version == "model-test-1"
    assert serving.fallback is False


def test_model_backend_without_model_serves_rules_and_marks_fallback() -> None:
    with override_settings(AI_BACKEND="model"):
        runtime.reset()
        user = with_hours(engineer())
        serving = services.serving_for(user.pk)
    assert serving.source == "rules"
    assert serving.fallback is True


def test_partial_traffic_split_serves_rules_outside_the_bucket(monkeypatch: pytest.MonkeyPatch) -> None:
    module = types.ModuleType("pow_ml.serve")
    module.load_all = lambda revisions, **_: fake_model()  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pow_ml.serve", module)
    user = with_hours(engineer())
    with override_settings(AI_BACKEND="model", AI_MODEL_TRAFFIC_PERCENT=0):
        runtime.reset()
        assert services.serving_for(user.pk).source == "rules"
        assert services.serving_for(user.pk).fallback is False


# ── ranking, shadow, candidates ───────────────────────────────────────────────


def test_rules_ranking_is_recorded_and_labelled_rules(caplog: Any) -> None:
    user = with_hours(engineer())
    ChallengeFactory(title="Grid alerts")
    ChallengeFactory(title="Ops dashboard", technologies=["React"])
    ranked = services.rank_for_engineer(user)
    assert ranked.source == "rules"
    assert len(ranked.items) == 2
    run = PredictionRun.objects.get(kind="rank")
    assert run.source == "rules" and run.status == "ok"


def test_matches_endpoint_labels_results_and_requires_hours() -> None:
    user = engineer()
    ChallengeFactory(title="Grid alerts")
    client = as_user(user)
    blocked = client.get("/api/matches")
    assert blocked.status_code == 409
    assert blocked.json()["error"] == "availability_required"
    with_hours(user)
    body = client.get("/api/matches").json()
    assert body[0]["ai_label"] == "Rules"
    assert body[0]["note"] == "Relevance, not a hiring prediction."
    assert 0 <= body[0]["score"] <= 100


def test_application_keeps_the_matches_session_it_came_from() -> None:
    user = with_hours(engineer())
    shown = ChallengeFactory(title="Grid alerts")
    other = ChallengeFactory(title="Ops dashboard")
    client = as_user(user)
    body = client.get("/api/matches").json()
    session_id = body[0]["session_id"]
    assert session_id and all(item["session_id"] == session_id for item in body)
    Event.objects.filter(type=EventType.MATCH_IMPRESSION.value, entity_id=str(other.pk)).delete()
    for challenge in (shown, other):
        client.post(
            f"/api/challenges/{challenge.pk}/apply",
            data=json.dumps({"session_id": session_id}),
            content_type="application/json",
        )
    assert str(Application.objects.get(challenge=shown, engineer=user).source_session_id) == session_id
    assert Application.objects.get(challenge=other, engineer=user).source_session_id is None


def test_shadow_is_only_scheduled_when_a_model_is_loaded() -> None:
    user = with_hours(engineer())
    ChallengeFactory()
    with (
        override_settings(AI_SHADOW=True),
        patch.object(current_app, "send_task") as send,
        patch("django.db.transaction.on_commit", side_effect=lambda f: f()),
    ):
        services.rank_for_engineer(user)
    send.assert_not_called()


def test_shadow_task_is_a_no_op_without_a_model() -> None:
    assert shadow_rank_task(1, []) == "no-model"
    assert not PredictionRun.objects.filter(kind="shadow").exists()


def test_candidates_are_visible_only_to_the_company_and_list_excluded_applicants() -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    ready = qualified_engineer(challenge)
    missing_hours = engineer()
    Application.objects.create(challenge=challenge, engineer=missing_hours)
    with_hours(ready)
    client = as_user(company.owner)
    body = client.get(f"/api/challenges/{challenge.pk}/candidates").json()
    assert [c["engineer_id"] for c in body] == [ready.pk]
    assert body[0]["excluded_without_availability"] == 1
    outsider = CompanyFactory(
        owner=UserFactory(email="x@corp.example"),
        website="https://corp.example",
        website_domain="corp.example",
        email_domain="corp.example",
        normalized_name="corp",
    )
    assert as_user(outsider.owner).get(f"/api/challenges/{challenge.pk}/candidates").status_code == 403


# ── skill levels ──────────────────────────────────────────────────────────────


def test_refresh_task_stores_measured_levels_with_source_and_version() -> None:

    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    attempt = QuizAttempt.objects.get(engineer=user)
    for question in Question.objects.filter(bank=challenge.quiz)[:5]:
        QuizAnswer.objects.create(
            attempt=attempt, question=question, selected=list(question.correct), correct=True, time_ms=700
        )
    refresh_skill_levels_task(user.pk)
    row = SkillLevel.objects.get(user=user, skill="Java")
    assert 0.0 <= row.level <= 1.0
    assert row.source == "rules"
    assert row.model_version


def test_quiz_submission_schedules_skill_refresh() -> None:

    challenge = ChallengeFactory()
    candidate = engineer()
    Application.objects.create(challenge=challenge, engineer=candidate)
    client = as_user(candidate)
    attempt_id = client.post(f"/api/challenges/{challenge.pk}/quiz/attempts").json()["id"]
    answers = [
        {"question_id": q.pk, "selected": list(q.correct), "time_ms": 800}
        for q in Question.objects.filter(bank=challenge.quiz)
    ]
    with (
        patch.object(current_app, "send_task") as send,
        patch("django.db.transaction.on_commit", side_effect=lambda f: f()),
    ):
        client.post(
            f"/api/quiz-attempts/{attempt_id}/submit",
            data=json.dumps({"answers": answers}),
            content_type="application/json",
        )
    send.assert_any_call("ai.tasks.refresh_skill_levels", args=[candidate.pk], retry=False)


def test_my_skills_labels_measured_levels_and_has_no_self_declared_yet() -> None:
    user = engineer()
    SkillLevel.objects.create(user=user, skill="Python", level=0.8, source="rules", model_version="rules-1")
    body = as_user(user).get("/api/me/skills").json()
    assert body["measured"][0]["label"] == "measured by quiz"
    assert body["self_declared"] == []


def test_prescore_records_a_run_and_stores_no_draft_from_rules() -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    as_user(user).post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION}),
        content_type="application/json",
    )

    submission = Submission.objects.get(challenge=challenge, engineer=user)
    assert prescore_submission_task(submission.pk) == "ok"
    run = PredictionRun.objects.get(kind="score")
    assert run.status == "ok"
    assert run.note == "No draft from the predictor."
    assert not DraftScore.objects.filter(submission=submission).exists()
    submission.refresh_from_db()
    assert submission.status == "submitted"


# ── reviewer draft endpoint and events ────────────────────────────────────────


def test_draft_endpoint_is_reviewer_only_and_logs_a_valid_event() -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    as_user(user).post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION}),
        content_type="application/json",
    )

    submission = Submission.objects.get(challenge=challenge, engineer=user)
    assert as_user(user).get(f"/api/submissions/{submission.pk}/draft").status_code == 403
    reviewer = reviewer_for(company)
    body = as_user(reviewer).get(f"/api/submissions/{submission.pk}/draft").json()
    assert body["draft"] is None
    assert body["ai_label"] == "Rules"
    event = Event.objects.get(type=EventType.DRAFT_SCORE_SHOWN.value)
    assert event.payload == {"submission_id": str(submission.pk), "draft": None, "confidence": None, "source": "rules"}
    assert event.actor_id == str(reviewer.pk)


def test_ai_info_is_admin_only_and_reports_backend_and_rates() -> None:
    assert as_user(engineer()).get("/api/ai/info").status_code == 403
    admin = UserFactory()
    grant(admin, Role.ADMIN)
    body = as_user(admin).get("/api/ai/info").json()["data"]
    assert body["backend"] == "rules"
    assert body["model_available"] is False
    assert body["traffic_percent"] == 100
    assert body["fallback_rate"] is None
    assert body["override_rate"] is None


def test_info_rates_are_computed_from_recorded_runs() -> None:
    PredictionRun.objects.create(kind="rank", source="rules", model_version="rules-1", served_by_fallback=True)
    PredictionRun.objects.create(kind="rank", source="rules", model_version="rules-1", served_by_fallback=False)
    admin = UserFactory()
    grant(admin, Role.ADMIN)
    assert as_user(admin).get("/api/ai/info").json()["data"]["fallback_rate"] == 0.5


def test_predictor_contract_objects_validate_with_extra_forbidden() -> None:
    with pytest.raises(ValidationError):
        EngineerIn(
            id="1",
            headline="",
            specialization="",
            skills=[],
            interests=[],
            availability_hours_per_week=1,
            preferred_difficulty=None,
            history={"accepted_count": 0, "submitted_count": 0},
            unexpected=True,
        )
    assert MatchOut and ScoreResult and SkillLevels


def test_refresh_task_for_unknown_user_is_a_no_op() -> None:
    assert refresh_skill_levels_task(999999) == 0
    assert SkillLevel.objects.count() == 0


def test_rank_candidates_service_directly() -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    ready = with_hours(qualified_engineer(challenge))
    ranked = services.rank_candidates(company.owner, challenge)
    assert [int(i.id) for i in ranked.items] == [ready.pk]
    assert ranked.source == "rules"


def test_real_loader_with_no_revisions_serves_rules_and_reports_reasons(tmp_path: Any) -> None:
    predictor = load_all({"skill": None, "embed": None, "rank": None, "score": None}, cache_dir=tmp_path)
    info = predictor.info()
    assert info["skill_source"] == "rules"
    assert info["rank_source"] == "rules"
    assert info["score_source"] == "rules"
    assert info["skill_reason"]


def test_synthetic_opt_in_reaches_the_loader_only_when_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[dict[str, Any]] = []
    module = types.ModuleType("pow_ml.serve")

    def loader(revisions: dict[str, Any], **kwargs: Any) -> MagicMock:
        calls.append(kwargs)
        return fake_model()

    module.load_all = loader  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pow_ml.serve", module)
    for allow in (False, True):
        with override_settings(AI_BACKEND="model", AI_ALLOW_SYNTHETIC_MODELS=allow):
            runtime.reset()
            runtime.current()
    assert "allow_synthetic" not in calls[0]
    assert calls[1]["allow_synthetic"] is True


def test_results_from_a_synthetic_demo_model_are_flagged(monkeypatch: pytest.MonkeyPatch) -> None:
    model = fake_model("pow-rank-0+synthetic-demo")
    rules = RulesPredictor()
    model.rank.side_effect = lambda e, c: RankResult(
        items=rules.rank(e, c).items, source="model", model_version="pow-rank-0+synthetic-demo"
    )
    module = types.ModuleType("pow_ml.serve")
    module.load_all = lambda revisions, **_: model  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pow_ml.serve", module)
    user = with_hours(engineer())
    ChallengeFactory()
    client = Client()
    client.force_login(user)
    with override_settings(AI_BACKEND="model", AI_MODEL_TRAFFIC_PERCENT=100, AI_ALLOW_SYNTHETIC_MODELS=True):
        runtime.reset()
        body = client.get("/api/matches").json()
    assert body and all(m["ai_label"] == "AI" and m["synthetic_demo"] is True for m in body)
    with override_settings(AI_BACKEND="rules"):
        runtime.reset()
        assert all(m["synthetic_demo"] is False for m in client.get("/api/matches").json())


def test_production_never_allows_synthetic_models() -> None:
    assert prod.AI_ALLOW_SYNTHETIC_MODELS is False


def test_reviewer_draft_is_computed_on_demand_when_the_submit_task_never_ran(monkeypatch: pytest.MonkeyPatch) -> None:
    model = fake_model("pow-score-0+synthetic-demo")
    model.score.return_value = ScoreResult(
        draft=RubricScores(
            correctness=70, code_quality=60, problem_solving=65, testing=40, documentation=55, communication=50
        ),
        confidence=0.7,
        source="model",
        model_version="pow-score-0+synthetic-demo",
    )
    module = types.ModuleType("pow_ml.serve")
    module.load_all = lambda revisions, **_: model  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pow_ml.serve", module)
    challenge = ChallengeFactory()
    author = qualified_engineer(challenge)
    submission = Submission.objects.create(
        challenge=challenge, engineer=author, status="submitted", pr_url=PR, explanation=EXPLANATION
    )
    Submission.objects.filter(pk=submission.pk).update(submitted_at=submission.created_at)
    reviewer = reviewer_for(challenge.company)
    client = Client()
    client.force_login(reviewer)
    with override_settings(AI_BACKEND="model", AI_MODEL_TRAFFIC_PERCENT=100):
        runtime.reset()
        first = client.get(f"/api/submissions/{submission.pk}/draft").json()
        second = client.get(f"/api/submissions/{submission.pk}/draft").json()
    assert first["ai_label"] == "AI" and first["synthetic_demo"] is True
    assert first["draft"]["correctness"] == 70
    assert second["draft"] == first["draft"]
    assert DraftScore.objects.filter(submission=submission).count() == 1
