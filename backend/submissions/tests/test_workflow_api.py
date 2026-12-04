import base64
import json
from collections.abc import Iterator
from typing import Any
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.test import Client
from pow_ml.events import EventType

from challenges.models import Application, Milestone
from events.models import Event
from integrations.models import ConnectedAccount
from integrations.providers import TokenSet
from integrations.services import store_tokens
from moderation.models import FraudFlag
from submissions.evidence import Response
from submissions.models import EvidenceCheck, Submission
from tests.factories import ChallengeFactory, engineer, qualified_engineer

pytestmark = pytest.mark.django_db

EXPLANATION = "I built the ingest job with retries, idempotent writes and tests for every edge case."
PR = "https://github.com/acme/grid/pull/12"


@pytest.fixture
def banks() -> None:
    call_command("seed_quizzes")


def _not_found(url: str, headers: Any) -> Response:
    return Response(status=404, headers={}, data=None)


@pytest.fixture(autouse=True)
def offline() -> Iterator[None]:
    with patch("submissions.evidence.default_fetch", side_effect=_not_found):
        yield


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def body(**overrides: Any) -> str:
    base: dict[str, Any] = {
        "pr_url": PR,
        "repo_url": "",
        "figma_url": "",
        "explanation": EXPLANATION,
        "supporting_links": [],
    }
    base.update(overrides)
    return json.dumps(base)


def test_workspace_requires_passing_the_quiz(banks: None) -> None:
    challenge = ChallengeFactory()
    user = engineer()
    Application.objects.create(challenge=challenge, engineer=user)
    response = as_user(user).get(f"/api/challenges/{challenge.pk}/workspace")
    assert response.status_code == 403
    assert response.json()["error"] == "not_qualified"


def test_workspace_lists_milestones_with_done_state(banks: None) -> None:
    challenge = ChallengeFactory()
    Milestone.objects.create(challenge=challenge, position=0, title="Ingest")
    alert = Milestone.objects.create(challenge=challenge, position=1, title="Alert")
    user = qualified_engineer(challenge)
    client = as_user(user)
    client.put(f"/api/challenges/{challenge.pk}/milestones/{alert.pk}")
    workspace = client.get(f"/api/challenges/{challenge.pk}/workspace").json()
    assert [m["done"] for m in workspace["milestones"]] == [False, True]
    assert workspace["submission"]["status"] == "draft"
    assert workspace["editable"] is True


def test_draft_rejects_malformed_urls_but_accepts_partial_work(banks: None) -> None:
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    client = as_user(user)
    bad = client.put(
        f"/api/challenges/{challenge.pk}/submission",
        data=body(pr_url="https://github.com/acme/grid"),
        content_type="application/json",
    )
    assert bad.status_code == 400
    partial = client.put(
        f"/api/challenges/{challenge.pk}/submission", data=body(explanation="short"), content_type="application/json"
    )
    assert partial.status_code == 200
    assert partial.json()["status"] == "draft"


def test_submit_requires_full_form_and_one_evidence_link(banks: None) -> None:
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    client = as_user(user)
    response = client.post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=body(pr_url="", explanation="too short"),
        content_type="application/json",
    )
    assert response.status_code == 400
    assert response.json()["error"] == "validation"


def test_submit_moves_to_submitted_runs_checks_and_updates_application(banks: None) -> None:
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    response = as_user(user).post(
        f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json"
    )
    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "submitted"
    assert result["submitted_at"] is not None
    assert [h["status"] for h in result["history"]] == ["draft", "submitted"]
    assert [c["kind"] for c in result["evidence_checks"]] == ["github-pr"]
    assert Application.objects.get(challenge=challenge, engineer=user).status == "submitted"
    assert Event.objects.filter(type=EventType.SUBMISSION_CREATED.value).count() == 1


def test_locked_while_under_review(banks: None) -> None:
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    client = as_user(user)
    client.post(f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json")
    edit = client.put(
        f"/api/challenges/{challenge.pk}/submission",
        data=body(explanation=EXPLANATION + " More."),
        content_type="application/json",
    )
    assert edit.status_code == 409
    assert edit.json()["error"] == "locked"
    again = client.post(
        f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json"
    )
    assert again.status_code == 409
    assert again.json()["error"] == "invalid_transition"


def test_same_evidence_claimed_by_two_engineers_is_flagged(banks: None) -> None:
    challenge = ChallengeFactory()
    first = qualified_engineer(challenge)
    second = qualified_engineer(challenge)
    as_user(first).post(
        f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json"
    )
    as_user(second).post(
        f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json"
    )
    flag = FraudFlag.objects.get(rule="evidence-claimed-by-multiple-users")
    assert flag.risk == "high"
    assert flag.status == "open"


def test_rerun_checks_stores_fresh_results(banks: None) -> None:
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    client = as_user(user)
    client.post(f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json")
    response = client.post(f"/api/challenges/{challenge.pk}/submission/checks")
    assert response.status_code == 200
    assert EvidenceCheck.objects.filter(submission__engineer=user).count() == 2


def test_milestone_toggle_is_a_switch(banks: None) -> None:
    challenge = ChallengeFactory()
    milestone = Milestone.objects.create(challenge=challenge, position=0, title="Ingest")
    user = qualified_engineer(challenge)
    client = as_user(user)
    on = client.put(f"/api/challenges/{challenge.pk}/milestones/{milestone.pk}").json()
    assert on["milestones"][0]["done"] is True
    off = client.put(f"/api/challenges/{challenge.pk}/milestones/{milestone.pk}").json()
    assert off["milestones"][0]["done"] is False


def test_milestone_of_another_challenge_is_not_found(banks: None) -> None:
    challenge = ChallengeFactory()
    other = ChallengeFactory()
    milestone = Milestone.objects.create(challenge=other, position=0, title="Elsewhere")
    user = qualified_engineer(challenge)
    assert as_user(user).put(f"/api/challenges/{challenge.pk}/milestones/{milestone.pk}").status_code == 404


def test_submission_status_is_draft_before_submit(banks: None) -> None:
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    as_user(user).put(f"/api/challenges/{challenge.pk}/submission", data=body(), content_type="application/json")
    assert Submission.objects.get(challenge=challenge, engineer=user).status == Submission.Status.DRAFT


def test_pr_opened_by_someone_else_than_the_connected_account_is_flagged(
    banks: None, settings: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = ["k1:" + base64.b64encode(b"K" * 32).decode()]
    challenge = ChallengeFactory()
    user = qualified_engineer(challenge)
    account = ConnectedAccount.objects.create(user=user, provider="github", provider_user_id="4242", username="nadia")
    store_tokens(account, TokenSet(access_token="user-token"))
    pr_url = json.loads(body())["pr_url"]
    owner, repo, _, number = pr_url.removeprefix("https://github.com/").split("/")
    api = f"https://api.github.com/repos/{owner}/{repo}/pulls/{number}"
    pr = {"user": {"login": "other", "id": 77}, "base": {"repo": {"full_name": f"{owner}/{repo}", "private": False}}}
    routes = {api: Response(200, {}, pr), f"{api}/reviews?per_page=100": Response(200, {}, [])}

    def fetch(url: str, headers: Any) -> Response:
        assert headers["Authorization"] == "Bearer user-token"
        return routes.get(url, Response(status=404, headers={}, data=None))

    monkeypatch.setattr("submissions.evidence.default_fetch", fetch)
    response = as_user(user).post(
        f"/api/challenges/{challenge.pk}/submission/submit", data=body(), content_type="application/json"
    )
    assert response.status_code == 200
    check = EvidenceCheck.objects.get(kind="github-pr")
    assert check.result["authorship"] == "author-mismatch"
    assert check.result["tokenUsed"] == "your-github-oauth-token"
    flag = FraudFlag.objects.get(rule="pr-author-mismatch")
    assert flag.subject_user == user and "@other" in flag.reason
