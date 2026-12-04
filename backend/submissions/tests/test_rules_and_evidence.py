from datetime import UTC, datetime
from typing import Any

import pytest

from core.errors import ApiError
from submissions import evidence
from submissions.evidence import RateLimited, Response, check_figma_file, check_github_pr, parse_figma_key, parse_pr_url
from submissions.models import Submission
from submissions.rules import (
    can_transition,
    is_figma_form,
    is_github_pr_form,
    is_repo_form,
    rubric_percent,
    summary_of,
    validate_scores,
    validate_submission_form,
)

NOW = datetime(2026, 12, 4, 10, 0, tzinfo=UTC)
RUBRIC_ALL_FOUR = {
    k: 4 for k in ("correctness", "code_quality", "problem_solving", "testing", "documentation", "communication")
}


def fake(routes: dict[str, Response]):  # type: ignore[no-untyped-def]
    def fetch(url: str, headers: Any) -> Response:
        return routes.get(url, Response(status=404, headers={}, data=None))

    return fetch


@pytest.mark.parametrize(
    ("current", "target", "role", "allowed"),
    [
        ("draft", "submitted", "engineer", True),
        ("draft", "accepted", "reviewer", False),
        ("submitted", "under-review", "reviewer", True),
        ("submitted", "submitted", "engineer", False),
        ("under-review", "accepted", "reviewer", True),
        ("under-review", "accepted", "engineer", False),
        ("revision-requested", "submitted", "engineer", True),
        ("accepted", "rejected", "reviewer", False),
        ("rejected", "submitted", "engineer", False),
    ],
)
def test_submission_transitions_are_enforced_by_role(current: str, target: str, role: str, allowed: bool) -> None:
    assert can_transition(current, target, role) is allowed


@pytest.mark.parametrize(
    ("value", "ok"),
    [
        ("https://github.com/acme/grid/pull/12", True),
        ("https://www.github.com/acme/grid/pull/12/", True),
        ("https://github.com/acme/grid", False),
        ("https://gitlab.com/acme/grid/pull/12", False),
        ("", True),
    ],
)
def test_pr_form_accepts_only_github_pull_requests(value: str, ok: bool) -> None:
    assert is_github_pr_form(value) is ok


def test_repo_and_figma_forms() -> None:
    assert is_repo_form("https://gitlab.com/acme/grid")
    assert not is_repo_form("https://example.com/acme/grid")
    assert is_figma_form("https://www.figma.com/design/abcdef1234/x")
    assert not is_figma_form("https://example.com/x")


def test_submission_form_requires_evidence_and_a_real_explanation() -> None:
    errors = validate_submission_form("", "", "", "too short", [])
    assert "explanation" in errors
    assert errors["pr_url"].startswith("Provide at least one evidence link")
    clean = validate_submission_form(
        "https://github.com/acme/grid/pull/3", "", "", "I wrote the ingest job and tests covering every edge case.", []
    )
    assert clean == {}


def test_submission_form_rejects_bad_supporting_links() -> None:
    errors = validate_submission_form(
        "https://github.com/acme/grid/pull/3",
        "",
        "",
        "A sufficiently long explanation for the reviewer to read.",
        ["notaurl"],
    )
    assert errors == {"supporting_links": "Each supporting link must be a valid URL"}


def test_rubric_percent_is_mean_over_five_points() -> None:
    assert rubric_percent(RUBRIC_ALL_FOUR) == 80
    assert rubric_percent({k: 5 for k in RUBRIC_ALL_FOUR}) == 100
    assert rubric_percent({k: 1 for k in RUBRIC_ALL_FOUR}) == 20


def test_scores_must_cover_all_criteria_with_whole_numbers_one_to_five() -> None:
    assert validate_scores(RUBRIC_ALL_FOUR) == RUBRIC_ALL_FOUR
    with pytest.raises(ValueError, match="missing rubric criteria"):
        validate_scores({"correctness": 4})
    with pytest.raises(ValueError, match="whole number from 1 to 5"):
        validate_scores({**RUBRIC_ALL_FOUR, "testing": 6})
    with pytest.raises(ValueError):
        validate_scores({**RUBRIC_ALL_FOUR, "testing": 3.5})
    with pytest.raises(ValueError):
        validate_scores({**RUBRIC_ALL_FOUR, "testing": True})


def test_summary_is_first_sentence_capped_at_240() -> None:
    assert summary_of("First sentence. Second one.") == "First sentence."
    long = "x" * 300 + "."
    result = summary_of(long)
    assert len(result) == 238  # 237 characters plus the ellipsis, as in the legacy code
    assert result.endswith("…")
    assert summary_of("   ") == ""


def test_parsers_extract_pr_and_figma_keys() -> None:
    assert parse_pr_url("https://github.com/acme/grid/pull/12?x=1") == ("acme", "grid", 12)
    assert parse_pr_url("https://github.com/acme/grid") is None
    assert parse_figma_key("https://www.figma.com/design/abcdef1234/Name?node-id=1") == "abcdef1234"
    assert parse_figma_key("https://figma.com/x") is None


def test_github_pr_check_reports_metadata_and_never_claims_authorship() -> None:
    pr = "https://api.github.com/repos/acme/grid/pulls/12"
    fetch = fake(
        {
            pr: Response(
                status=200,
                headers={},
                data={
                    "title": "Ingest pipeline",
                    "state": "closed",
                    "merged": True,
                    "merged_at": "2026-11-30T09:00:00Z",
                    "user": {"login": "yasmine", "id": 99},
                    "base": {"repo": {"full_name": "Acme/Grid", "private": False, "language": "Python"}},
                },
            ),
            f"{pr}/reviews?per_page=100": Response(
                status=200, headers={}, data=[{"state": "APPROVED"}, {"state": "COMMENTED"}]
            ),
            f"{pr}/commits?per_page=100": Response(status=200, headers={}, data=[{}, {}, {}]),
        }
    )
    result = check_github_pr(
        "https://github.com/acme/grid/pull/12", fetch, token=None, expected_repo="https://github.com/acme/grid", now=NOW
    )
    assert result["accessible"] is True
    assert result["authorship"] == "unverified-no-connected-account"
    assert result["repoMatchesChallenge"] is True
    assert result["reviews"] == {"approved": 1, "changesRequested": 0, "commented": 1}
    assert result["commits"] == {"total": 3, "byConnectedAccount": None}
    assert result["tokenUsed"] == "unauthenticated"
    assert "not proof of authorship" in result["statements"][0]


def test_inaccessible_pr_is_recorded_not_raised() -> None:
    result = check_github_pr(
        "https://github.com/acme/private/pull/1", fake({}), token=None, expected_repo=None, now=NOW
    )
    assert result["accessible"] is False
    assert result["authorship"] == "unknown-inaccessible"
    assert "private" in result["accessNote"]


def test_rate_limit_is_surfaced_as_service_unavailable() -> None:
    limited = {
        "https://api.github.com/repos/acme/grid/pulls/12": Response(
            status=403, headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1798000000"}, data=None
        )
    }
    with pytest.raises(RateLimited) as caught:
        check_github_pr("https://github.com/acme/grid/pull/12", fake(limited), token=None, expected_repo=None, now=NOW)
    assert caught.value.status == 503
    assert caught.value.code == "github_rate_limited"


def test_github_check_rejects_non_pr_urls_with_bad_request() -> None:
    with pytest.raises(ApiError) as caught:
        check_github_pr("https://github.com/acme/grid", fake({}), token=None, expected_repo=None, now=NOW)
    assert caught.value.status == 400


def test_figma_without_connection_is_not_connected() -> None:
    result = check_figma_file(
        "https://www.figma.com/design/abcdef1234/x", fake({}), token=None, viewer_id=None, now=NOW
    )
    assert result["authorship"] == "figma-not-connected"
    assert result["accessible"] is False


def test_figma_with_connection_counts_my_versions_as_partial_evidence() -> None:
    meta = "https://api.figma.com/v1/files/abcdef1234/meta"
    versions = "https://api.figma.com/v1/files/abcdef1234/versions"
    fetch = fake(
        {
            meta: Response(status=200, headers={}, data={"file": {"name": "Checkout", "creator": {"id": "other"}}}),
            versions: Response(
                status=200,
                headers={},
                data={"versions": [{"user": {"id": "me"}}, {"user": {"id": "me"}}, {"user": {"id": "x"}}]},
            ),
        }
    )
    result = check_figma_file("https://www.figma.com/design/abcdef1234/x", fetch, token="t", viewer_id="me", now=NOW)
    assert result["authorship"] == "connected-account-saved-versions"
    assert result["contributorVersions"] == 2
    assert result["versionCount"] == 3
    assert "partial evidence" in result["statements"][1]


def test_figma_denied_file_is_inaccessible() -> None:
    meta = "https://api.figma.com/v1/files/abcdef1234/meta"
    result = check_figma_file(
        "https://www.figma.com/design/abcdef1234/x",
        fake({meta: Response(status=403, headers={}, data=None)}),
        token="t",
        viewer_id="me",
        now=NOW,
    )
    assert result["accessible"] is False
    assert result["authorship"] == "unknown-inaccessible"


def test_statuses_match_the_model_choices() -> None:
    assert {s.value for s in Submission.Status} == {
        "draft",
        "submitted",
        "under-review",
        "revision-requested",
        "accepted",
        "rejected",
    }
    assert evidence.REQUEST_TIMEOUT_SECONDS == 10.0


def _pr_routes(author_id: int, commit_authors: list[int]) -> dict[str, Response]:
    pr = "https://api.github.com/repos/acme/grid/pulls/12"
    return {
        pr: Response(
            status=200,
            headers={},
            data={
                "state": "open",
                "merged": False,
                "user": {"login": "someone", "id": author_id},
                "base": {"repo": {"full_name": "acme/grid", "private": True}},
            },
        ),
        f"{pr}/reviews?per_page=100": Response(status=200, headers={}, data=[]),
        f"{pr}/commits?per_page=100": Response(
            status=200, headers={}, data=[{"author": {"id": a}} for a in commit_authors]
        ),
    }


@pytest.mark.parametrize(
    ("author_id", "expected"),
    [(4242, "opened-by-connected-account"), (77, "author-mismatch")],
)
def test_connected_account_decides_authorship_by_id_and_uses_its_token(author_id: int, expected: str) -> None:
    seen: list[Any] = []
    routes = _pr_routes(author_id, [4242, 4242, 77])

    def fetch(url: str, headers: Any) -> Response:
        seen.append(headers)
        return routes.get(url, Response(status=404, headers={}, data=None))

    connected = evidence.ConnectedGitHub(provider_user_id="4242", login="nadia", token="user-token")
    result = check_github_pr(
        "https://github.com/acme/grid/pull/12",
        fetch,
        token="server-token",
        expected_repo=None,
        now=NOW,
        connected=connected,
    )
    assert result["authorship"] == expected
    assert result["tokenUsed"] == "your-github-oauth-token"
    assert result["connectedAccount"] == {"login": "nadia"}
    assert result["commits"] == {"total": 3, "byConnectedAccount": 2}
    assert all(h["Authorization"] == "Bearer user-token" for h in seen)
