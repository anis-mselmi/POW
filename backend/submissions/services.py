from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from pow_ml.events import EventType

from accounts.models import User
from accounts.roles import Role, has_role
from ai.services import record_evaluation
from challenges.models import Application, Challenge, Milestone
from companies.models import Company
from companies.permissions import can_review, company_staff_ids
from core.errors import ApiError, bad_request, conflict, forbidden, not_found
from core.tasks import enqueue
from events.services import log_event
from integrations.models import Provider
from integrations.services import connected_token
from moderation.services import raise_flag
from notifications.services import notify
from quizzes.models import QuizAttempt
from recruitment.services import upsert_from_challenge

from . import evidence
from .evidence import FetchError, JsonFetch
from .models import RUBRIC_KEYS, Evaluation, EvidenceCheck, Submission, SubmissionEvent
from .rules import (
    EDITABLE_STATUSES,
    FEEDBACK_MIN,
    can_transition,
    is_figma_form,
    is_github_pr_form,
    is_repo_form,
    is_valid_url,
    rubric_percent,
    validate_scores,
    validate_submission_form,
)

Status = Submission.Status


@dataclass(frozen=True)
class DraftInput:
    pr_url: str
    repo_url: str
    figma_url: str
    explanation: str
    supporting_links: list[str]


def _engineer_or_fail(user: User) -> None:
    if not has_role(user, Role.ENGINEER):
        raise forbidden("Switch to an engineer account.")


def _passed(user: User, challenge: Challenge) -> bool:
    return QuizAttempt.objects.filter(challenge=challenge, engineer=user, passed=True).exists()


def require_workspace_access(user: User, challenge: Challenge) -> Application:
    _engineer_or_fail(user)
    application = Application.objects.filter(challenge=challenge, engineer=user).first()
    if application is None or not _passed(user, challenge):
        raise forbidden("Pass the qualification quiz to unlock the workspace.", "not_qualified")
    return application


def submission_for(user: User, challenge: Challenge) -> Submission | None:
    return Submission.objects.filter(challenge=challenge, engineer=user).first()


def _record(submission: Submission, status: str, actor: User | None, actor_name: str, note: str = "") -> None:
    SubmissionEvent.objects.create(
        submission=submission, status=status, actor=actor, actor_name=actor_name, note=note[:200]
    )


def _get_or_create(user: User, challenge: Challenge) -> Submission:
    existing = submission_for(user, challenge)
    if existing is not None:
        return existing
    with transaction.atomic():
        submission = Submission.objects.create(challenge=challenge, engineer=user)
        _record(submission, Status.DRAFT, user, user.name)
        log_event(
            EventType.SUBMISSION_CREATED,
            actor_id=str(user.pk),
            entity_id=str(submission.pk),
            payload={"challenge_id": str(challenge.pk)},
        )
    return submission


def _draft_errors(data: DraftInput) -> dict[str, str]:
    errors: dict[str, str] = {}
    if data.pr_url and not is_github_pr_form(data.pr_url):
        errors["pr_url"] = "Enter a GitHub pull request URL, e.g. https://github.com/org/repo/pull/12"
    if data.repo_url and not is_repo_form(data.repo_url):
        errors["repo_url"] = "Enter a GitHub, GitLab or Bitbucket repository URL"
    if data.figma_url and not is_figma_form(data.figma_url):
        errors["figma_url"] = "Enter a figma.com URL"
    if not all(is_valid_url(link) for link in data.supporting_links):
        errors["supporting_links"] = "Each supporting link must be a valid URL"
    return errors


def save_draft(user: User, challenge: Challenge, data: DraftInput) -> Submission:
    require_workspace_access(user, challenge)
    errors = _draft_errors(data)
    if errors:
        raise bad_request(next(iter(errors.values())), "validation")
    submission = _get_or_create(user, challenge)
    if submission.status not in EDITABLE_STATUSES:
        raise conflict("This submission is locked while it is being reviewed.", "locked")
    submission.pr_url = data.pr_url
    submission.repo_url = data.repo_url
    submission.figma_url = data.figma_url
    submission.explanation = data.explanation.strip()
    submission.supporting_links = [link.strip() for link in data.supporting_links if link.strip()]
    submission.save()
    return submission


def toggle_milestone(user: User, challenge: Challenge, milestone: Milestone) -> Submission:
    require_workspace_access(user, challenge)
    if milestone.challenge_id != challenge.pk:
        raise not_found("Milestone not found")
    submission = _get_or_create(user, challenge)
    if submission.milestones_done.filter(pk=milestone.pk).exists():
        submission.milestones_done.remove(milestone)
    else:
        submission.milestones_done.add(milestone)
    return submission


def _checks_for(
    submission: Submission,
    *,
    fetch: JsonFetch,
    github_token: str | None,
    now: datetime,
) -> list[EvidenceCheck]:
    checks: list[EvidenceCheck] = []
    github = connected_token(submission.engineer, Provider.GITHUB)
    figma = connected_token(submission.engineer, Provider.FIGMA)
    connected_github = (
        evidence.ConnectedGitHub(provider_user_id=github[0].provider_user_id, login=github[0].username, token=github[1])
        if github
        else None
    )
    expected = submission.challenge.reference_repo or None
    if submission.pr_url:
        try:
            result = evidence.check_github_pr(
                submission.pr_url,
                fetch,
                token=github_token,
                expected_repo=expected,
                now=now,
                connected=connected_github,
            )
            kind = EvidenceCheck.Kind.GITHUB_PR
        except (FetchError, ApiError) as exc:
            result = {"message": _message(exc), "checkedAt": now.isoformat()}
            kind = EvidenceCheck.Kind.ERROR
        checks.append(
            EvidenceCheck.objects.create(submission=submission, kind=kind, url=submission.pr_url, result=result)
        )
    if submission.figma_url:
        try:
            result = evidence.check_figma_file(
                submission.figma_url,
                fetch,
                token=figma[1] if figma else None,
                viewer_id=figma[0].provider_user_id if figma else None,
                now=now,
            )
            kind = EvidenceCheck.Kind.FIGMA_FILE
        except (FetchError, ApiError) as exc:
            result = {"message": _message(exc), "checkedAt": now.isoformat()}
            kind = EvidenceCheck.Kind.ERROR
        checks.append(
            EvidenceCheck.objects.create(submission=submission, kind=kind, url=submission.figma_url, result=result)
        )
    return checks


def _message(exc: Exception) -> str:
    if isinstance(exc, ApiError):
        return exc.message
    return "Could not reach the evidence provider; try again later."


def _flag_shared_evidence(submission: Submission, url: str) -> None:
    others = (
        EvidenceCheck.objects.filter(url__iexact=url)
        .exclude(submission=submission)
        .values_list("submission__engineer_id", "submission__challenge_id")
    )
    engineers = {engineer for engineer, _ in others} | {submission.engineer_id}
    challenges = {challenge for _, challenge in others} | {submission.challenge_id}
    if len(engineers) > 1:
        raise_flag(
            rule="evidence-claimed-by-multiple-users",
            risk="high",
            reason=f"The same evidence was submitted by {len(engineers)} different accounts.",
            subject_type="evidence",
            subject_id=url.lower(),
            subject_user=submission.engineer,
            evidence={"accounts": len(engineers)},
        )
    elif len(challenges) > 1:
        raise_flag(
            rule="evidence-reused-across-challenges",
            risk="medium",
            reason=f"The same evidence was submitted for {len(challenges)} different challenges.",
            subject_type="evidence",
            subject_id=url.lower(),
            subject_user=submission.engineer,
            evidence={"challenges": len(challenges)},
        )


def _flag_author_mismatch(submission: Submission, result: dict[str, Any]) -> None:
    author = (result.get("author") or {}).get("login", "")
    connected = (result.get("connectedAccount") or {}).get("login", "")
    raise_flag(
        rule="pr-author-mismatch",
        risk="medium",
        reason=(
            f"Pull request was opened by @{author}, not by the submitter's connected GitHub account (@{connected}). "
            "Could be a co-authored or team PR — needs review."
        ),
        subject_type="submission",
        subject_id=submission.pk,
        subject_user=submission.engineer,
        evidence={"prAuthor": author, "connected": connected},
    )


def run_evidence_checks(
    submission: Submission,
    *,
    fetch: JsonFetch | None = None,
    github_token: str | None = None,
    now: datetime | None = None,
) -> list[EvidenceCheck]:
    checked_at = now or timezone.now()
    checks = _checks_for(
        submission,
        fetch=fetch or evidence.default_fetch,
        github_token=github_token or settings.GITHUB_TOKEN or None,
        now=checked_at,
    )
    for check in checks:
        if check.kind != EvidenceCheck.Kind.ERROR:
            _flag_shared_evidence(submission, check.url)
        if check.kind == EvidenceCheck.Kind.GITHUB_PR and check.result.get("authorship") == "author-mismatch":
            _flag_author_mismatch(submission, check.result)
    return checks


def submit(
    user: User, challenge: Challenge, data: DraftInput | None = None, *, fetch: JsonFetch | None = None
) -> Submission:
    require_workspace_access(user, challenge)
    submission = _get_or_create(user, challenge)
    current = submission.status
    if not can_transition(current, Status.SUBMITTED, "engineer"):
        raise conflict(f"A submission cannot be submitted from status “{current}”.", "invalid_transition")
    if data is not None:
        submission.pr_url = data.pr_url
        submission.repo_url = data.repo_url
        submission.figma_url = data.figma_url
        submission.explanation = data.explanation.strip()
        submission.supporting_links = [link.strip() for link in data.supporting_links if link.strip()]
    errors = validate_submission_form(
        submission.pr_url,
        submission.repo_url,
        submission.figma_url,
        submission.explanation,
        submission.supporting_links,
    )
    if errors:
        raise bad_request(next(iter(errors.values())), "validation")
    with transaction.atomic():
        note = "Revised submission" if current == Status.REVISION_REQUESTED else ""
        submission.status = Status.SUBMITTED
        submission.submitted_at = timezone.now()
        submission.save()
        _record(submission, Status.SUBMITTED, user, user.name, note)
        Application.objects.filter(challenge=challenge, engineer=user).update(status=Application.Status.SUBMITTED)
    run_evidence_checks(submission, fetch=fetch)
    _notify_submitted(user, submission)
    enqueue("ai.tasks.prescore_submission", [submission.pk])
    return submission


def reviewer_context(user: User, submission: Submission) -> Company:
    company = submission.challenge.company
    if not has_role(user, Role.REVIEWER):
        raise forbidden("Switch to a company reviewer account to review submissions.", "not_reviewer")
    if not can_review(user, company):
        raise forbidden("You can only review submissions for your company's challenges.", "wrong_company")
    return company


def start_review(user: User, submission: Submission) -> Submission:
    reviewer_context(user, submission)
    if not can_transition(submission.status, Status.UNDER_REVIEW, "reviewer"):
        raise conflict("Only newly submitted solutions can be moved to review.", "invalid_transition")
    with transaction.atomic():
        submission.status = Status.UNDER_REVIEW
        submission.save(update_fields=["status", "updated_at"])
        _record(submission, Status.UNDER_REVIEW, user, user.name)
    notify(
        [submission.engineer_id],
        kind="feedback",
        title="Your submission is under review",
        body=f"{user.name} started reviewing “{submission.challenge.title}”.",
        link=f"/workspace/{submission.challenge_id}",
    )
    return submission


@dataclass(frozen=True)
class EvaluationInput:
    scores: Mapping[str, object]
    feedback: str
    decision: str
    recommend_interview: bool


DECISION_STATUS = {
    Evaluation.Decision.ACCEPTED: Status.ACCEPTED,
    Evaluation.Decision.REVISION_REQUESTED: Status.REVISION_REQUESTED,
    Evaluation.Decision.REJECTED: Status.REJECTED,
}
DECISION_APPLICATION = {
    Evaluation.Decision.ACCEPTED: Application.Status.COMPLETED,
    Evaluation.Decision.REJECTED: Application.Status.NOT_SELECTED,
}


def evaluate(user: User, submission: Submission, data: EvaluationInput) -> Evaluation:
    reviewer_context(user, submission)
    if submission.status == Status.SUBMITTED:
        start_review(user, submission)
        submission.refresh_from_db()
    try:
        decision = Evaluation.Decision(data.decision)
    except ValueError as exc:
        raise bad_request("decision: unknown value", "validation") from exc
    if not can_transition(submission.status, DECISION_STATUS[decision], "reviewer"):
        raise conflict(f"Cannot move a submission from “{submission.status}” to “{decision}”.", "invalid_transition")
    if len(data.feedback.strip()) < FEEDBACK_MIN:
        raise bad_request("Please write at least a short feedback message.", "validation")
    try:
        scores = validate_scores(data.scores)
    except ValueError as exc:
        raise bad_request(str(exc), "validation") from exc
    with transaction.atomic():
        evaluation = Evaluation.objects.create(
            submission=submission,
            reviewer=user,
            scores=scores,
            feedback=data.feedback.strip(),
            decision=decision,
            recommend_interview=data.recommend_interview,
            draft=None,
            overridden=False,
        )
        submission.status = DECISION_STATUS[decision]
        submission.save(update_fields=["status", "updated_at"])
        _record(submission, submission.status, user, user.name, data.feedback.strip()[:140])
        if decision in DECISION_APPLICATION:
            Application.objects.filter(challenge=submission.challenge, engineer=submission.engineer).update(
                status=DECISION_APPLICATION[decision]
            )
    record_evaluation(user, evaluation, scores)
    _notify_evaluated(user, submission, evaluation)
    return evaluation


def overall_percent(evaluation: Evaluation) -> int:
    return rubric_percent({k: int(evaluation.scores[k]) for k in RUBRIC_KEYS})


def _notify_submitted(engineer: User, submission: Submission) -> None:
    challenge = submission.challenge
    notify(
        [engineer.pk],
        kind="submission",
        title="Submission received",
        body=f"Your solution to “{challenge.title}” was submitted for review.",
        link=f"/workspace/{challenge.pk}",
    )
    notify(
        company_staff_ids(challenge.company, ("reviewer",)),
        kind="submission",
        title="Submission awaiting review",
        body=f"{engineer.name} — {challenge.title}",
        link=f"/reviewer/submissions/{submission.pk}",
    )
    notify(
        company_staff_ids(challenge.company, ("owner",)),
        kind="submission",
        title="New submission received",
        body=f"{engineer.name} submitted a solution to “{challenge.title}”.",
        link="/company",
    )


def _notify_evaluated(reviewer: User, submission: Submission, evaluation: Evaluation) -> None:
    challenge = submission.challenge
    titles = {
        Evaluation.Decision.ACCEPTED: "Contribution accepted",
        Evaluation.Decision.REVISION_REQUESTED: "Revision requested",
        Evaluation.Decision.REJECTED: "Submission not accepted",
    }
    decision = Evaluation.Decision(evaluation.decision)
    notify(
        [submission.engineer_id],
        kind="accepted" if decision == Evaluation.Decision.ACCEPTED else "feedback",
        title=titles[decision],
        body=f"{reviewer.name} reviewed “{challenge.title}” ({overall_percent(evaluation)}% overall).",
        link=f"/workspace/{challenge.pk}",
    )
    if decision == Evaluation.Decision.ACCEPTED:
        note = f"Reviewer {reviewer.name} recommends an interview." if evaluation.recommend_interview else ""
        upsert_from_challenge(submission.engineer, challenge, "challenge-completed", note)
