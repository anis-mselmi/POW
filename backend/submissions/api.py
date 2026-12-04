from datetime import datetime
from typing import Any

from django.db.models import Exists, Max, OuterRef, Subquery
from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from accounts.models import User
from accounts.permissions import current_user, require_roles
from accounts.roles import Role
from certificates.models import Certificate
from challenges.models import Challenge, Milestone
from companies.models import CompanyMembership
from core.errors import not_found
from quizzes.models import QuizAttempt

from . import services
from .models import RUBRIC_KEYS, Evaluation, EvidenceCheck, Submission
from .rules import EDITABLE_STATUSES
from .services import DraftInput, EvaluationInput

workspace_router = Router(tags=["workspace"])
reviewer_router = Router(tags=["reviewer"])


class DraftIn(Schema):
    pr_url: str = Field(default="", max_length=500)
    repo_url: str = Field(default="", max_length=500)
    figma_url: str = Field(default="", max_length=500)
    explanation: str = Field(default="", max_length=4000)
    supporting_links: list[str] = Field(default_factory=list, max_length=10)

    def to_input(self) -> DraftInput:
        return DraftInput(
            pr_url=self.pr_url.strip(),
            repo_url=self.repo_url.strip(),
            figma_url=self.figma_url.strip(),
            explanation=self.explanation,
            supporting_links=[link.strip() for link in self.supporting_links if link.strip()],
        )


class EvidenceCheckOut(Schema):
    id: int
    kind: str
    url: str
    result: dict[str, Any]
    checked_at: datetime


class HistoryOut(Schema):
    status: str
    actor_name: str
    note: str
    at: datetime


class SubmissionOut(Schema):
    id: int
    status: str
    pr_url: str
    repo_url: str
    figma_url: str
    explanation: str
    supporting_links: list[str]
    milestones_done: list[int]
    submitted_at: datetime | None
    history: list[HistoryOut]
    evidence_checks: list[EvidenceCheckOut]


class MilestoneStateOut(Schema):
    id: int
    position: int
    title: str
    done: bool


class ScoresIn(Schema):
    correctness: int
    code_quality: int
    problem_solving: int
    testing: int
    documentation: int
    communication: int


class EvaluationIn(Schema):
    scores: ScoresIn
    feedback: str = Field(min_length=1, max_length=4000)
    decision: str = Field(max_length=30)
    recommend_interview: bool = False


class EvaluationOut(Schema):
    id: int
    reviewer_name: str
    scores: dict[str, int]
    percent: int
    feedback: str
    decision: str
    recommend_interview: bool
    created_at: datetime


class WorkspaceOut(Schema):
    challenge_id: int
    title: str
    milestones: list[MilestoneStateOut]
    reference_repo: str
    reference_figma: str
    submission: SubmissionOut | None
    editable: bool
    can_submit: bool
    evaluations: list[EvaluationOut]
    certificate_id: str | None


class ReviewQueueItem(Schema):
    id: int
    challenge_id: int
    challenge_title: str
    engineer_name: str
    status: str
    submitted_at: datetime | None
    updated_at: datetime
    has_certificate: bool
    best_quiz_score: int | None


class QuizScoreOut(Schema):
    score: int | None
    passed: bool
    submitted_at: datetime | None


class ReviewDetailOut(Schema):
    id: int
    challenge_id: int
    challenge_title: str
    engineer_name: str
    engineer_id: int
    status: str
    pr_url: str
    repo_url: str
    figma_url: str
    explanation: str
    supporting_links: list[str]
    evidence_checks: list[EvidenceCheckOut]
    evaluations: list[EvaluationOut]
    rubric_keys: list[str]
    engineer_headline: str
    milestones: list[MilestoneStateOut]
    history: list[HistoryOut]
    quiz_attempts: list[QuizScoreOut]
    certificate_id: str | None
    certificate_issued_at: datetime | None
    can_issue_certificate: bool


def _evidence_out(check: EvidenceCheck) -> EvidenceCheckOut:
    return EvidenceCheckOut(
        id=check.pk, kind=check.kind, url=check.url, result=check.result, checked_at=check.checked_at
    )


def _history_out(submission: Submission) -> list[HistoryOut]:
    return [
        HistoryOut(status=h.status, actor_name=h.actor_name, note=h.note, at=h.at) for h in submission.history.all()
    ]


def _submission_out(submission: Submission) -> SubmissionOut:
    return SubmissionOut(
        id=submission.pk,
        status=submission.status,
        pr_url=submission.pr_url,
        repo_url=submission.repo_url,
        figma_url=submission.figma_url,
        explanation=submission.explanation,
        supporting_links=list(submission.supporting_links),
        milestones_done=list(submission.milestones_done.values_list("pk", flat=True)),
        submitted_at=submission.submitted_at,
        history=_history_out(submission),
        evidence_checks=[_evidence_out(c) for c in submission.evidence_checks.all()],
    )


def _workspace(challenge: Challenge, user: User) -> WorkspaceOut:
    submission = services.submission_for(user, challenge)
    done = set(submission.milestones_done.values_list("pk", flat=True)) if submission else set()
    editable = submission is None or submission.status in EDITABLE_STATUSES
    can_submit = editable
    return WorkspaceOut(
        challenge_id=challenge.pk,
        title=challenge.title,
        milestones=[
            MilestoneStateOut(id=m.pk, position=m.position, title=m.title, done=m.pk in done)
            for m in challenge.milestones.all()
        ],
        reference_repo=challenge.reference_repo,
        reference_figma=challenge.reference_figma,
        submission=_submission_out(submission) if submission else None,
        editable=editable,
        can_submit=can_submit,
        evaluations=[_evaluation_out(e) for e in _engineer_evaluations(submission)],
        certificate_id=_certificate_id(submission),
    )


def _engineer_evaluations(submission: Submission | None) -> list[Evaluation]:
    """The reviews of the engineer's own submission, newest first. Feedback is part of the product, not hidden."""
    if submission is None:
        return []
    return list(Evaluation.objects.filter(submission=submission).select_related("reviewer").order_by("-created_at"))


def _certificate_id(submission: Submission | None) -> str | None:
    if submission is None:
        return None
    return Certificate.objects.filter(submission=submission).values_list("public_id", flat=True).first()


def _challenge_for(challenge_id: int) -> Challenge:
    challenge = Challenge.objects.select_related("company", "quiz").filter(pk=challenge_id).first()
    if challenge is None:
        raise not_found("Challenge not found")
    return challenge


@workspace_router.get("/{challenge_id}/workspace", response=WorkspaceOut, summary="Workspace for a qualified engineer")
def get_workspace(request: HttpRequest, challenge_id: int) -> WorkspaceOut:
    user = current_user(request)
    challenge = _challenge_for(challenge_id)
    services.require_workspace_access(user, challenge)
    return _workspace(challenge, user)


@workspace_router.put("/{challenge_id}/submission", response=SubmissionOut, summary="Save the submission draft")
def save_draft(request: HttpRequest, challenge_id: int, payload: DraftIn) -> SubmissionOut:
    user = current_user(request)
    challenge = _challenge_for(challenge_id)
    return _submission_out(services.save_draft(user, challenge, payload.to_input()))


@workspace_router.post(
    "/{challenge_id}/submission/submit", response=SubmissionOut, summary="Submit the solution for review"
)
def submit(request: HttpRequest, challenge_id: int, payload: DraftIn) -> SubmissionOut:
    user = current_user(request)
    challenge = _challenge_for(challenge_id)
    return _submission_out(services.submit(user, challenge, payload.to_input()))


@workspace_router.post("/{challenge_id}/submission/checks", response=SubmissionOut, summary="Re-run evidence checks")
def rerun_checks(request: HttpRequest, challenge_id: int) -> SubmissionOut:
    user = current_user(request)
    challenge = _challenge_for(challenge_id)
    services.require_workspace_access(user, challenge)
    submission = services.submission_for(user, challenge)
    if submission is None:
        raise not_found("Submission not found")
    services.run_evidence_checks(submission)
    return _submission_out(submission)


@workspace_router.put("/{challenge_id}/milestones/{milestone_id}", response=WorkspaceOut, summary="Toggle a milestone")
def toggle_milestone(request: HttpRequest, challenge_id: int, milestone_id: int) -> WorkspaceOut:
    user = current_user(request)
    challenge = _challenge_for(challenge_id)
    milestone = Milestone.objects.filter(pk=milestone_id).first()
    if milestone is None:
        raise not_found("Milestone not found")
    services.toggle_milestone(user, challenge, milestone)
    return _workspace(challenge, user)


def _reviewable_submission(submission_id: int, user: User) -> Submission:
    submission = Submission.objects.select_related("challenge__company", "engineer").filter(pk=submission_id).first()
    if submission is None:
        raise not_found("Submission not found")
    services.reviewer_context(user, submission)
    return submission


@reviewer_router.get("/submissions", response=list[ReviewQueueItem], summary="Submissions for companies you review")
def queue(request: HttpRequest) -> list[ReviewQueueItem]:
    user = require_roles(request, [Role.REVIEWER])
    company_ids = CompanyMembership.objects.filter(user=user, role=CompanyMembership.Role.REVIEWER).values_list(
        "company_id", flat=True
    )
    submissions = (
        Submission.objects.filter(challenge__company_id__in=list(company_ids))
        .exclude(status=Submission.Status.DRAFT)
        .select_related("challenge", "engineer")
        .annotate(
            has_certificate=Exists(Certificate.objects.filter(submission=OuterRef("pk"))),
            best_quiz_score=Subquery(
                QuizAttempt.objects.filter(challenge=OuterRef("challenge"), engineer=OuterRef("engineer"))
                .values("engineer")
                .annotate(best=Max("score"))
                .values("best")[:1]
            ),
        )
        .order_by("-submitted_at")
    )
    return [
        ReviewQueueItem(
            id=s.pk,
            challenge_id=s.challenge_id,
            challenge_title=s.challenge.title,
            engineer_name=s.engineer.name,
            status=s.status,
            submitted_at=s.submitted_at,
            updated_at=s.updated_at,
            has_certificate=s.has_certificate,
            best_quiz_score=s.best_quiz_score,
        )
        for s in submissions
    ]


def _evaluation_out(evaluation: Evaluation) -> EvaluationOut:
    scores = {k: int(evaluation.scores[k]) for k in RUBRIC_KEYS}
    return EvaluationOut(
        id=evaluation.pk,
        reviewer_name=evaluation.reviewer.name,
        scores=scores,
        percent=services.overall_percent(evaluation),
        feedback=evaluation.feedback,
        decision=evaluation.decision,
        recommend_interview=evaluation.recommend_interview,
        created_at=evaluation.created_at,
    )


@reviewer_router.get("/submissions/{submission_id}", response=ReviewDetailOut, summary="Evaluation view")
def detail(request: HttpRequest, submission_id: int) -> ReviewDetailOut:
    user = require_roles(request, [Role.REVIEWER])
    submission = _reviewable_submission(submission_id, user)
    return ReviewDetailOut(
        id=submission.pk,
        challenge_id=submission.challenge_id,
        challenge_title=submission.challenge.title,
        engineer_name=submission.engineer.name,
        engineer_id=submission.engineer_id,
        status=submission.status,
        pr_url=submission.pr_url,
        repo_url=submission.repo_url,
        figma_url=submission.figma_url,
        explanation=submission.explanation,
        supporting_links=list(submission.supporting_links),
        evidence_checks=[_evidence_out(c) for c in submission.evidence_checks.all()],
        evaluations=[_evaluation_out(e) for e in submission.evaluations.select_related("reviewer").all()],
        rubric_keys=list(RUBRIC_KEYS),
        **_review_context(submission),
    )


def _review_context(submission: Submission) -> dict[str, Any]:
    """What a reviewer sees next to the evidence: milestones, history, quiz results and certificate state."""
    done = set(submission.milestones_done.values_list("pk", flat=True))
    certificate = Certificate.objects.filter(submission=submission).first()
    attempts = QuizAttempt.objects.filter(
        challenge=submission.challenge, engineer=submission.engineer, submitted_at__isnull=False
    ).order_by("started_at")
    profile = getattr(submission.engineer, "engineer_profile", None)
    accepted = submission.evaluations.filter(decision=Evaluation.Decision.ACCEPTED).exists()
    return {
        "engineer_headline": profile.headline if profile else "",
        "milestones": [
            MilestoneStateOut(id=m.pk, position=m.position, title=m.title, done=m.pk in done)
            for m in submission.challenge.milestones.all()
        ],
        "history": _history_out(submission),
        "quiz_attempts": [QuizScoreOut(score=a.score, passed=a.passed, submitted_at=a.submitted_at) for a in attempts],
        "certificate_id": certificate.public_id if certificate else None,
        "certificate_issued_at": certificate.issued_at if certificate else None,
        "can_issue_certificate": certificate is None and submission.status == Submission.Status.ACCEPTED and accepted,
    }


@reviewer_router.post("/submissions/{submission_id}/start-review", response=ReviewDetailOut, summary="Start reviewing")
def start_review(request: HttpRequest, submission_id: int) -> ReviewDetailOut:
    user = require_roles(request, [Role.REVIEWER])
    submission = _reviewable_submission(submission_id, user)
    services.start_review(user, submission)
    return detail(request, submission_id)


@reviewer_router.post(
    "/submissions/{submission_id}/evaluation", response=EvaluationOut, summary="Record the evaluation and decision"
)
def evaluate(request: HttpRequest, submission_id: int, payload: EvaluationIn) -> EvaluationOut:
    user = require_roles(request, [Role.REVIEWER])
    submission = _reviewable_submission(submission_id, user)
    data = EvaluationInput(
        scores=payload.scores.model_dump(),
        feedback=payload.feedback,
        decision=payload.decision,
        recommend_interview=payload.recommend_interview,
    )
    return _evaluation_out(services.evaluate(user, submission, data))
