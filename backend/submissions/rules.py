import re
from collections.abc import Mapping
from urllib.parse import urlparse

from .models import RUBRIC_KEYS, Submission

TRANSITIONS: dict[str, frozenset[str]] = {
    Submission.Status.DRAFT: frozenset({Submission.Status.SUBMITTED}),
    Submission.Status.SUBMITTED: frozenset({Submission.Status.UNDER_REVIEW}),
    Submission.Status.UNDER_REVIEW: frozenset(
        {Submission.Status.REVISION_REQUESTED, Submission.Status.ACCEPTED, Submission.Status.REJECTED}
    ),
    Submission.Status.REVISION_REQUESTED: frozenset({Submission.Status.SUBMITTED}),
    Submission.Status.ACCEPTED: frozenset(),
    Submission.Status.REJECTED: frozenset(),
}

ENGINEER_TARGETS = frozenset({Submission.Status.SUBMITTED})
REVIEWER_TARGETS = frozenset(
    {
        Submission.Status.UNDER_REVIEW,
        Submission.Status.REVISION_REQUESTED,
        Submission.Status.ACCEPTED,
        Submission.Status.REJECTED,
    }
)
EDITABLE_STATUSES = frozenset({Submission.Status.DRAFT, Submission.Status.REVISION_REQUESTED})
EXPLANATION_MIN = 40
EXPLANATION_MAX = 4000
FEEDBACK_MIN = 10
SUMMARY_MAX = 240
RUBRIC_SCORE_MIN = 1
RUBRIC_SCORE_MAX = 5
CONTRACT_SCALE = 20

GITHUB_PR_FORM = re.compile(r"^/[\w.-]+/[\w.-]+/pull/\d+/?$")


def can_transition(current: str, target: str, role: str) -> bool:
    if target not in TRANSITIONS.get(current, frozenset()):
        return False
    if role == "engineer":
        return target in ENGINEER_TARGETS
    if role == "reviewer":
        return target in REVIEWER_TARGETS
    return False


def _host(value: str) -> str | None:
    try:
        parsed = urlparse(value)
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return None
    return parsed.hostname.removeprefix("www.").lower()


def is_github_pr_form(value: str) -> bool:
    if not value:
        return True
    return _host(value) == "github.com" and bool(GITHUB_PR_FORM.match(urlparse(value).path))


def is_repo_form(value: str) -> bool:
    if not value:
        return True
    return _host(value) in ("github.com", "gitlab.com", "bitbucket.org")


def is_figma_form(value: str) -> bool:
    if not value:
        return True
    return _host(value) == "figma.com"


def is_valid_url(value: str) -> bool:
    return _host(value) is not None


def validate_submission_form(
    pr_url: str, repo_url: str, figma_url: str, explanation: str, supporting_links: list[str]
) -> dict[str, str]:
    errors: dict[str, str] = {}
    if not is_github_pr_form(pr_url):
        errors["pr_url"] = "Enter a GitHub pull request URL, e.g. https://github.com/org/repo/pull/12"
    if not is_repo_form(repo_url):
        errors["repo_url"] = "Enter a GitHub, GitLab or Bitbucket repository URL"
    if not is_figma_form(figma_url):
        errors["figma_url"] = "Enter a figma.com URL"
    text = explanation.strip()
    if len(text) < EXPLANATION_MIN:
        errors["explanation"] = f"Explain your approach in at least {EXPLANATION_MIN} characters"
    if len(text) > EXPLANATION_MAX:
        errors["explanation"] = f"Keep the explanation under {EXPLANATION_MAX} characters"
    if not all(is_valid_url(link) for link in supporting_links):
        errors["supporting_links"] = "Each supporting link must be a valid URL"
    if not (pr_url or repo_url or figma_url):
        errors["pr_url"] = "Provide at least one evidence link (pull request, repository or Figma file)"
    return errors


def rubric_percent(scores: Mapping[str, int]) -> int:
    values = [scores[k] for k in RUBRIC_KEYS]
    return int((sum(values) / (len(values) * RUBRIC_SCORE_MAX)) * 100 + 0.5)


def validate_scores(scores: Mapping[str, object]) -> dict[str, int]:
    missing = [k for k in RUBRIC_KEYS if k not in scores]
    if missing:
        raise ValueError(f"missing rubric criteria: {', '.join(missing)}")
    cleaned: dict[str, int] = {}
    for key in RUBRIC_KEYS:
        value = scores[key]
        if not isinstance(value, int) or isinstance(value, bool) or not RUBRIC_SCORE_MIN <= value <= RUBRIC_SCORE_MAX:
            raise ValueError(f"{key} must be a whole number from {RUBRIC_SCORE_MIN} to {RUBRIC_SCORE_MAX}")
        cleaned[key] = value
    return cleaned


def summary_of(explanation: str) -> str:
    first = re.split(r"(?<=\.)\s", explanation.strip(), maxsplit=1)[0] if explanation.strip() else ""
    return first if len(first) <= SUMMARY_MAX else f"{first[: SUMMARY_MAX - 3]}…"


def to_contract_scores(scores: Mapping[str, int]) -> dict[str, float]:
    """Reviewer steps 1-5 become pow-ml's 0-100 scale. Step times 20 reproduces the app's overall percent exactly."""
    return {key: float(scores[key] * CONTRACT_SCALE) for key in RUBRIC_KEYS}


CONTRACT_DECISION = {
    "accepted": "accept",
    "rejected": "reject",
    "revision-requested": "needs_work",
}
