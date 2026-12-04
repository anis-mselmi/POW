import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import httpx

from core.errors import ApiError

PR_RE = re.compile(
    r"^https://github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100})/pull/(\d{1,7})/?(?:[?#].*)?$"
)
FIGMA_RE = re.compile(r"^https://(?:www\.)?figma\.com/(?:file|design|proto|board)/([A-Za-z0-9]{10,64})(?:[/?#].*)?$")
REQUEST_TIMEOUT_SECONDS = 10.0
HTTP_OK_MIN = 200
HTTP_OK_MAX = 300
HTTP_FORBIDDEN = 403
HTTP_NOT_FOUND = 404
HTTP_RATE_LIMITED = 429
GITHUB_STATEMENTS = (
    "A matching GitHub username alone is not proof of authorship.",
    "A merged pull request does not mean the work meets the company's requirements. "
    "Reviewer evaluation remains mandatory.",
)
FIGMA_STATEMENT = "Having access to a Figma file does not prove you designed it. Company review remains mandatory."


class FetchError(Exception):
    pass


class RateLimited(ApiError):
    def __init__(self, reset_at: datetime | None) -> None:
        when = reset_at.strftime("%H:%M UTC") if reset_at else "later"
        super().__init__(503, "github_rate_limited", f"GitHub API rate limit reached. Try again after {when}.")


@dataclass(frozen=True)
class Response:
    status: int
    headers: Mapping[str, str]
    data: Any

    @property
    def ok(self) -> bool:
        return HTTP_OK_MIN <= self.status < HTTP_OK_MAX


JsonFetch = Callable[[str, Mapping[str, str]], Response]


@dataclass(frozen=True)
class ConnectedGitHub:
    """The submitter's connected GitHub account: its numeric id, login and a usable OAuth token."""

    provider_user_id: str
    login: str
    token: str


def default_fetch(url: str, headers: Mapping[str, str]) -> Response:
    try:
        response = httpx.get(url, headers=dict(headers), timeout=REQUEST_TIMEOUT_SECONDS, follow_redirects=False)
    except httpx.HTTPError as exc:
        raise FetchError(type(exc).__name__) from exc
    data: Any = None
    if response.content:
        try:
            data = response.json()
        except ValueError:
            data = None
    return Response(status=response.status_code, headers={k.lower(): v for k, v in response.headers.items()}, data=data)


def parse_pr_url(url: str) -> tuple[str, str, int] | None:
    match = PR_RE.match(url.strip())
    if not match:
        return None
    return match.group(1), match.group(2), int(match.group(3))


def parse_figma_key(url: str) -> str | None:
    match = FIGMA_RE.match(url.strip())
    return match.group(1) if match else None


def _github_headers(token: str | None) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "pow-evidence-check",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _rate_limit_reset(response: Response) -> datetime | None:
    raw = response.headers.get("x-ratelimit-reset")
    return datetime.fromtimestamp(int(raw), tz=UTC) if raw and raw.isdigit() else None


REPO_URL_RE = re.compile(
    r"^https://github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100}?)(?:\.git)?/?$"
)


def repo_slug(url: str | None) -> str | None:
    if not url:
        return None
    match = REPO_URL_RE.match(url.strip())
    return f"{match.group(1)}/{match.group(2)}".lower() if match else None


def check_github_pr(
    url: str,
    fetch: JsonFetch,
    *,
    token: str | None,
    expected_repo: str | None,
    now: datetime,
    connected: ConnectedGitHub | None = None,
) -> dict[str, Any]:
    """PR metadata and authorship. With a connected account its token is used and the PR author is compared by id."""
    parsed = parse_pr_url(url)
    if parsed is None:
        raise ApiError(
            400, "invalid_url", "Not a GitHub pull request URL (expected https://github.com/owner/repo/pull/123)"
        )
    owner, repo, number = parsed
    full_name = f"{owner}/{repo}".lower()
    expected = repo_slug(expected_repo)
    if connected is not None:
        token = connected.token
    token_used = "your-github-oauth-token" if connected else ("server-token" if token else "unauthenticated")
    connected_id = connected.provider_user_id if connected else None
    base = f"https://api.github.com/repos/{owner}/{repo}/pulls/{number}"
    headers = _github_headers(token)
    response = fetch(base, headers)
    if response.status in (HTTP_FORBIDDEN, HTTP_RATE_LIMITED) and response.headers.get("x-ratelimit-remaining") == "0":
        raise RateLimited(_rate_limit_reset(response))
    base_result: dict[str, Any] = {
        "url": url,
        "repository": full_name,
        "number": number,
        "tokenUsed": token_used,
        "expectedRepository": expected,
        "repoMatchesChallenge": (full_name == expected) if expected else None,
        "statements": list(GITHUB_STATEMENTS),
        "checkedAt": now.isoformat(),
        "connectedAccount": {"login": connected.login} if connected else None,
        "authorship": "unverified-no-connected-account",
    }
    if not response.ok or not isinstance(response.data, dict):
        note = (
            "Not found with the available credentials: the repository may be private, renamed, "
            "or the pull request may not exist."
            if response.status == HTTP_NOT_FOUND
            else f"GitHub returned {response.status}."
        )
        return {
            **base_result,
            "accessible": False,
            "accessNote": note,
            "author": None,
            "authorship": "unknown-inaccessible",
        } | {
            "state": None,
            "merged": None,
            "mergedAt": None,
            "reviews": None,
            "commits": None,
            "title": None,
        }
    data = response.data
    reviews = fetch(f"{base}/reviews?per_page=100", headers)
    commits = fetch(f"{base}/commits?per_page=100", headers)
    review_list = reviews.data if reviews.ok and isinstance(reviews.data, list) else None
    commit_list = commits.data if commits.ok and isinstance(commits.data, list) else None
    author_id = str(data["user"]["id"])
    if connected_id is None:
        authorship = "unverified-no-connected-account"
    else:
        authorship = "opened-by-connected-account" if author_id == connected_id else "author-mismatch"
    by_connected = (
        sum(1 for c in commit_list if str((c.get("author") or {}).get("id", "")) == connected_id)
        if commit_list is not None and connected_id
        else None
    )
    return {
        **base_result,
        "repository": str(data["base"]["repo"]["full_name"]),
        "repoMatchesChallenge": (str(data["base"]["repo"]["full_name"]).lower() == expected) if expected else None,
        "accessible": True,
        "accessNote": "Private repository, readable with your authorization. Metadata is shown only to you and admins."
        if data["base"]["repo"].get("private")
        else "Public repository.",
        "author": {"login": data["user"]["login"], "id": author_id},
        "authorship": authorship,
        "state": data.get("state"),
        "merged": data.get("merged"),
        "mergedAt": data.get("merged_at"),
        "title": data.get("title"),
        "reviews": None
        if review_list is None
        else {
            "approved": sum(1 for r in review_list if r.get("state") == "APPROVED"),
            "changesRequested": sum(1 for r in review_list if r.get("state") == "CHANGES_REQUESTED"),
            "commented": sum(1 for r in review_list if r.get("state") == "COMMENTED"),
        },
        "commits": None if commit_list is None else {"total": len(commit_list), "byConnectedAccount": by_connected},
    }


def check_figma_file(
    url: str, fetch: JsonFetch, *, token: str | None, viewer_id: str | None, now: datetime
) -> dict[str, Any]:
    key = parse_figma_key(url)
    if key is None:
        raise ApiError(400, "invalid_url", "Not a Figma file URL (expected https://www.figma.com/design/<key>/...)")
    base = {"url": url, "fileKey": key, "checkedAt": now.isoformat(), "statements": [FIGMA_STATEMENT]}
    empty = {"fileName": None, "lastTouchedAt": None, "versionCount": None, "contributorVersions": None}
    if not token:
        return {
            **base,
            **empty,
            "accessible": False,
            "accessNote": "Connect Figma to let POW read this file's metadata with your permission.",
            "authorship": "figma-not-connected",
        }
    headers = {"Authorization": f"Bearer {token}"}
    meta = fetch(f"https://api.figma.com/v1/files/{key}/meta", headers)
    if not meta.ok or not isinstance(meta.data, dict):
        note = (
            "Your Figma account cannot open this file (not shared with you, or it does not exist)."
            if meta.status in (HTTP_FORBIDDEN, HTTP_NOT_FOUND)
            else f"Figma returned {meta.status}."
        )
        return {**base, **empty, "accessible": False, "accessNote": note, "authorship": "unknown-inaccessible"}
    file_info = meta.data.get("file") or {}
    versions = fetch(f"https://api.figma.com/v1/files/{key}/versions", headers)
    version_list = versions.data.get("versions", []) if versions.ok and isinstance(versions.data, dict) else None
    creator_id = str((file_info.get("creator") or {}).get("id", ""))
    mine = sum(1 for v in version_list or [] if viewer_id and str((v.get("user") or {}).get("id", "")) == viewer_id)
    total = len(version_list) if version_list is not None else 0
    creator_is_me = bool(viewer_id) and creator_id == viewer_id
    statement = (
        f"Your connected account saved {mine} of the {total} named versions returned by the API. "
        "This is partial evidence, not proof of sole authorship."
        if mine > 0
        else "No saved versions by your connected account were returned by the API — authorship is unverified."
    )
    return {
        **base,
        "statements": [FIGMA_STATEMENT, statement],
        "accessible": True,
        "accessNote": "Metadata read with your Figma authorization.",
        "fileName": file_info.get("name") or meta.data.get("name"),
        "lastTouchedAt": file_info.get("last_touched_at"),
        "versionCount": total if version_list is not None else None,
        "contributorVersions": mine if version_list is not None else None,
        "authorship": "connected-account-saved-versions" if (mine > 0 or creator_is_me) else "unverified-authorship",
    }
