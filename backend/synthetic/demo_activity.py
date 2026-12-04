"""The demo's activity: applications, quiz results, submissions, reviews, certificates and recruitment.

Rows are written directly (the fixture describes finished history, not actions to replay). Timestamps come from the
fixture, moved by the same offset as the deadlines. Reviewers who have no account in the fixture become demo users.
"""

from datetime import timedelta
from typing import Any

from accounts.models import User
from accounts.roles import Role, grant
from certificates.models import Certificate
from certificates.services import verification_code
from challenges.models import Application, Challenge
from companies.models import Company, CompanyMembership, VerificationRequest
from quizzes.models import QuizAttempt
from recruitment.models import Invitation, PipelineEntry, StageChange
from submissions.models import Evaluation, Submission, SubmissionEvent

from .demo_base import DemoRefs, demo_user, shift

SCORE_KEYS = {
    "correctness": "correctness",
    "codeQuality": "code_quality",
    "problemSolving": "problem_solving",
    "testing": "testing",
    "documentation": "documentation",
    "communication": "communication",
}


def seed_activity(data: dict[str, Any], refs: DemoRefs, offset: timedelta) -> None:
    reviewers: dict[str, User] = {}
    submissions = _submissions(data, refs, offset)
    _applications(data, refs, offset)
    _attempts(data, refs, offset)
    _evaluations(data, refs, submissions, reviewers, offset)
    _certificates(data, refs, submissions, reviewers, offset)
    entries = _pipeline(data, refs, offset)
    _invitations(data, refs, entries, offset)
    _verification_requests(refs)


def _engineer(refs: DemoRefs, engineer_id: str) -> User:
    return refs.engineers[engineer_id]


def _applications(data: dict[str, Any], refs: DemoRefs, offset: timedelta) -> None:
    for row in data["applications"]:
        app = Application.objects.create(
            challenge=refs.challenges[row["challengeId"]],
            engineer=_engineer(refs, row["engineerId"]),
            status=row["status"],
            motivation=row["motivation"],
        )
        Application.objects.filter(pk=app.pk).update(applied_at=shift(row["appliedAt"], offset))


def _attempts(data: dict[str, Any], refs: DemoRefs, offset: timedelta) -> None:
    for row in data["attempts"]:
        challenge = refs.challenges[row["challengeId"]]
        started = shift(row["startedAt"], offset)
        QuizAttempt.objects.create(
            challenge=challenge,
            bank=challenge.quiz,
            engineer=_engineer(refs, row["engineerId"]),
            started_at=started,
            deadline_at=started + timedelta(seconds=challenge.quiz.time_limit_seconds),
            submitted_at=shift(row["completedAt"], offset),
            timed_out=row["timedOut"],
            score=row["score"],
            correct_count=row["correctCount"],
            total=row["total"],
            passed=row["passed"],
        )


def _submissions(data: dict[str, Any], refs: DemoRefs, offset: timedelta) -> dict[str, Submission]:
    out: dict[str, Submission] = {}
    for row in data["submissions"]:
        challenge: Challenge = refs.challenges[row["challengeId"]]
        submitted = [h for h in row["history"] if h["status"] == "submitted"]
        submission = Submission.objects.create(
            challenge=challenge,
            engineer=_engineer(refs, row["engineerId"]),
            status=row["status"],
            pr_url=row["prUrl"],
            repo_url=row["repoUrl"],
            figma_url=row["figmaUrl"],
            explanation=row["explanation"],
            supporting_links=row["supportingLinks"],
            submitted_at=shift(submitted[0]["at"], offset) if submitted else None,
        )
        done = set(row["milestonesDone"])
        submission.milestones_done.set([m for m in challenge.milestones.all() if m.title in done])
        for h in row["history"]:
            event = SubmissionEvent.objects.create(
                submission=submission, status=h["status"], actor_name=h["by"], note=h.get("note", "")[:200]
            )
            SubmissionEvent.objects.filter(pk=event.pk).update(at=shift(h["at"], offset))
        out[row["id"]] = submission
    return out


def _reviewer(refs: DemoRefs, reviewers: dict[str, User], reviewer_id: str, name: str, company: Company) -> User:
    """A fixture reviewer: an existing demo account, or a demo account created for an external reviewer."""
    if reviewer_id in refs.users:
        return refs.users[reviewer_id]
    if reviewer_id not in reviewers:
        user = demo_user(f"{reviewer_id}@demo.pow.example", name)
        grant(user, Role.REVIEWER)
        reviewers[reviewer_id] = user
    user = reviewers[reviewer_id]
    CompanyMembership.objects.get_or_create(
        company=company, user=user, defaults={"role": CompanyMembership.Role.REVIEWER}
    )
    return user


def _evaluations(
    data: dict[str, Any],
    refs: DemoRefs,
    submissions: dict[str, Submission],
    reviewers: dict[str, User],
    offset: timedelta,
) -> None:
    for row in data["evaluations"]:
        submission = submissions[row["submissionId"]]
        reviewer = _reviewer(refs, reviewers, row["reviewerId"], row["reviewerName"], submission.challenge.company)
        evaluation = Evaluation.objects.create(
            submission=submission,
            reviewer=reviewer,
            scores={SCORE_KEYS[k]: v for k, v in row["scores"].items()},
            feedback=row["feedback"],
            decision=row["decision"],
            recommend_interview=row["recommendInterview"],
        )
        Evaluation.objects.filter(pk=evaluation.pk).update(created_at=shift(row["createdAt"], offset))


def _certificates(
    data: dict[str, Any],
    refs: DemoRefs,
    submissions: dict[str, Submission],
    reviewers: dict[str, User],
    offset: timedelta,
) -> None:
    for row in data["certificates"]:
        submission = submissions[row["submissionId"]]
        engineer = _engineer(refs, row["engineerId"])
        reviewer = _reviewer(refs, reviewers, row["reviewerId"], row["reviewerName"], submission.challenge.company)
        issued = shift(row["issuedAt"], offset)
        Certificate.objects.create(
            submission=submission,
            engineer=engineer,
            company=refs.companies[row["companyId"]],
            challenge=refs.challenges[row["challengeId"]],
            reviewer=reviewer,
            public_id=row["id"],
            challenge_title=row["challengeTitle"],
            summary=row["summary"][:240],
            technologies=row["technologies"],
            reviewer_name=row["reviewerName"],
            overall_score=row["overallScore"],
            verification_code=verification_code(row["id"], engineer.pk, issued),
            issued_at=issued,
        )


def _pipeline(data: dict[str, Any], refs: DemoRefs, offset: timedelta) -> dict[str, PipelineEntry]:
    out: dict[str, PipelineEntry] = {}
    for row in data["recruitment"]:
        entry = PipelineEntry.objects.create(
            company=refs.companies[row["companyId"]],
            engineer=_engineer(refs, row["engineerId"]),
            challenge=refs.challenges.get(row.get("challengeId") or ""),
            stage=row["stage"],
            notes=row["notes"],
        )
        previous = ""
        for h in row["history"]:
            change = StageChange.objects.create(
                entry=entry, from_stage=previous, to_stage=h["status"], actor_name=h["by"], note=h.get("note", "")[:300]
            )
            StageChange.objects.filter(pk=change.pk).update(at=shift(h["at"], offset))
            previous = h["status"]
        PipelineEntry.objects.filter(pk=entry.pk).update(updated_at=shift(row["updatedAt"], offset))
        out[row["id"]] = entry
    return out


def _invitations(data: dict[str, Any], refs: DemoRefs, entries: dict[str, PipelineEntry], offset: timedelta) -> None:
    by_name = {u.name: u for u in refs.users.values()}
    for row in data["invitations"]:
        entry = entries[row["recruitmentId"]]
        recruiter = by_name.get(row["recruiterName"], entry.company.owner)
        invitation = Invitation.objects.create(
            entry=entry,
            recruiter=recruiter,
            recruiter_name=row["recruiterName"],
            scheduled_at=shift(row["scheduledAt"], offset),
            format=row["format"],
            message=row["message"],
            status=row["status"],
            responded_at=shift(row["respondedAt"], offset) if row.get("respondedAt") else None,
        )
        Invitation.objects.filter(pk=invitation.pk).update(created_at=shift(row["createdAt"], offset))


def _verification_requests(refs: DemoRefs) -> None:
    """Companies seeded as pending get an open request, so an admin can review them in the demo."""
    for company in refs.companies.values():
        if company.status == Company.Status.PENDING_REVIEW:
            VerificationRequest.objects.create(
                company=company, status=Company.Status.PENDING_REVIEW, submitted_by=company.owner, checks=[]
            )
