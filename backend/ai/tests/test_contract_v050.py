import json
from collections.abc import Iterator
from typing import Any
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.test import Client
from pow_ml.events import EventType
from pow_ml.features.match import FEATURE_NAMES
from pow_ml.features.rank import RANK_FEATURE_NAMES
from pow_ml.schemas import MatchOut, RankResult

from accounts.models import EngineerProfile
from accounts.roles import Role, grant
from ai import adapters, runtime
from ai.models import DraftScore
from events.models import Event
from submissions.evidence import Response
from submissions.models import EvidenceCheck, Submission
from submissions.rules import rubric_percent, to_contract_scores
from tests.factories import RUBRIC_FOUR, ChallengeFactory, CompanyFactory, engineer, qualified_engineer, reviewer_for

pytestmark = pytest.mark.django_db

EXPLANATION = "I built the ingest job with retries, idempotent writes and tests for every edge case."
PR = "https://github.com/acme/grid/pull/12"
CONTRACT_KEYS = {"correctness", "code_quality", "problem_solving", "testing", "documentation", "communication"}


@pytest.fixture(autouse=True)
def _seed() -> None:
    call_command("seed_quizzes")


@pytest.fixture(autouse=True)
def _offline() -> Iterator[None]:
    runtime.reset()
    with patch(
        "submissions.evidence.default_fetch",
        side_effect=lambda url, headers: Response(status=404, headers={}, data=None),
    ):
        yield
    runtime.reset()


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def ready(user: Any) -> Any:
    EngineerProfile.objects.update_or_create(
        user=user,
        defaults={
            "headline": "Backend",
            "specialization": "Backend",
            "availability_hours_per_week": 20,
            "preferred_difficulty": "intermediate",
            "interests": ["Backend"],
        },
    )
    return user


def submitted(company: Any) -> Submission:
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    response = as_user(user).post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION}),
        content_type="application/json",
    )
    assert response.status_code == 200
    return Submission.objects.get(pk=response.json()["id"])


def evaluate(reviewer: Any, submission: Submission, scores: dict[str, int]) -> Any:
    return as_user(reviewer).post(
        f"/api/reviewer/submissions/{submission.pk}/evaluation",
        data=json.dumps(
            {
                "scores": scores,
                "feedback": "Clear structure and sensible tests for the ingest path.",
                "decision": "accepted",
                "recommend_interview": False,
            }
        ),
        content_type="application/json",
    )


# ── match impressions ─────────────────────────────────────────────────────────


def test_ranking_logs_one_impression_per_shown_challenge_with_its_feature_vector() -> None:
    user = ready(engineer())
    ChallengeFactory(title="Grid alerts")
    ChallengeFactory(title="Ops dashboard", technologies=["React"])
    body = as_user(user).get("/api/matches")
    assert body.status_code == 200
    impressions = list(Event.objects.filter(type=EventType.MATCH_IMPRESSION.value).order_by("payload__position"))
    assert len(impressions) == 2
    assert [e.payload["position"] for e in impressions] == [0, 1]
    snapshot = impressions[0].payload["feature_snapshot"]
    assert set(snapshot) == set(RANK_FEATURE_NAMES)
    assert all(0.0 <= snapshot[name] <= 1.0 for name in FEATURE_NAMES)
    assert impressions[0].payload["source"] == "rules"
    sessions = {e.payload["session_id"] for e in impressions}
    assert len(sessions) == 1
    assert all(e.payload["surface"] == "engineer_matches" for e in impressions)


def test_items_without_features_are_not_logged_with_an_invented_snapshot() -> None:
    user = ready(engineer())
    challenge = ChallengeFactory()
    fake = type("Fake", (), {})()
    fake.rank = lambda engineer_in, inputs: RankResult(
        items=[MatchOut(id=str(challenge.pk), score=0.5, eligible=True, reasons=[], missing_skills=[], features=None)],
        source="rules",
        model_version="rules-1",
    )
    fake.info = lambda: {"name": "rules", "version": "0", "model_version": "rules-1", "feature_schema_version": "1"}
    with patch("ai.services.runtime.current") as current:
        current.return_value = type(
            "RT", (), {"backend": "rules", "rules": fake, "model": None, "model_error": None, "revisions": {}}
        )()
        as_user(user).get("/api/matches")
    assert not Event.objects.filter(type=EventType.MATCH_IMPRESSION.value).exists()


# ── evidence counts stay null when unknown ────────────────────────────────────


def test_unknown_evidence_counts_are_sent_as_null_not_zero() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    payload = adapters.submission_to_ai(submission).model_dump()
    evidence = payload["evidence"]
    assert evidence["lines_added"] is None
    assert evidence["review_rounds"] is None
    assert evidence["commits"] is None
    assert evidence["has_figma"] is False


def test_measured_commit_count_is_sent_when_github_returned_it() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    EvidenceCheck.objects.create(
        submission=submission, kind="github-pr", url=PR, result={"commits": {"total": 4, "byConnectedAccount": None}}
    )
    assert adapters.submission_to_ai(submission).evidence.commits == 4


def test_a_capped_commit_page_is_treated_as_unknown() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    EvidenceCheck.objects.create(
        submission=submission, kind="github-pr", url=PR, result={"commits": {"total": 100, "byConnectedAccount": None}}
    )
    assert adapters.submission_to_ai(submission).evidence.commits is None


# ── drafts and evaluation events ──────────────────────────────────────────────


def test_evaluation_logs_contract_rubric_on_0_to_100_with_snake_keys() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    assert evaluate(reviewer_for(company), submission, RUBRIC_FOUR).status_code == 200
    event = Event.objects.get(type=EventType.EVALUATION_SUBMITTED.value)
    assert set(event.payload["final"]) == CONTRACT_KEYS
    assert "architecture" not in event.payload["final"]
    assert all(v == 80.0 for v in event.payload["final"].values())
    assert event.payload["decision"] == "accept"
    assert event.payload["draft"] is None
    assert event.payload["overridden"] is False


def test_stored_draft_is_shown_and_an_edited_final_counts_as_override() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    draft_scores = {k: 60.0 for k in CONTRACT_KEYS}
    DraftScore.objects.create(
        submission=submission, scores=draft_scores, confidence=0.7, source="model", model_version="pow-test"
    )
    reviewer = reviewer_for(company)
    shown = as_user(reviewer).get(f"/api/submissions/{submission.pk}/draft").json()
    assert shown["draft"] == draft_scores
    assert shown["source"] == "model"
    assert shown["ai_label"] == "AI"
    assert evaluate(reviewer, submission, RUBRIC_FOUR).status_code == 200
    event = Event.objects.get(type=EventType.EVALUATION_SUBMITTED.value)
    assert event.payload["draft"] == draft_scores
    assert event.payload["overridden"] is True
    assert event.model_version == "pow-test"


def test_draft_shown_event_carries_the_draft_it_showed() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    DraftScore.objects.create(
        submission=submission,
        scores={k: 50.0 for k in CONTRACT_KEYS},
        confidence=None,
        source="model",
        model_version="pow-test",
    )
    as_user(reviewer_for(company)).get(f"/api/submissions/{submission.pk}/draft")
    event = Event.objects.get(type=EventType.DRAFT_SCORE_SHOWN.value)
    assert event.payload["draft"] == {k: 50.0 for k in CONTRACT_KEYS}


def test_override_rate_is_reported_from_recorded_evaluations() -> None:
    company = CompanyFactory()
    submission = submitted(company)
    DraftScore.objects.create(
        submission=submission,
        scores={k: 60.0 for k in CONTRACT_KEYS},
        confidence=None,
        source="model",
        model_version="pow-test",
    )
    evaluate(reviewer_for(company), submission, RUBRIC_FOUR)
    admin_user = engineer()

    grant(admin_user, Role.ADMIN)
    assert as_user(admin_user).get("/api/ai/info").json()["data"]["override_rate"] == 1.0


def test_rubric_percent_still_matches_the_app_after_the_scale_change() -> None:

    scores = {
        "correctness": 4,
        "code_quality": 4,
        "problem_solving": 4,
        "testing": 4,
        "documentation": 4,
        "communication": 4,
    }
    assert rubric_percent(scores) == 80
    assert to_contract_scores(scores)["correctness"] == 80.0
    assert all(k in CONTRACT_KEYS for k in to_contract_scores(scores))
