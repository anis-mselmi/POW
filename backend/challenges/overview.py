"""Company dashboard figures, computed on the server from the company's own rows."""

from typing import Any

from django.db.models import Count

from certificates.models import Certificate
from companies.models import Company
from recruitment.models import Invitation, PipelineEntry
from submissions.models import Submission, SubmissionEvent

from .models import Application, Challenge


def company_overview(company: Company) -> dict[str, Any]:
    """Dashboard figures for one company: pipeline counts, funnel, applicants per challenge and recent activity."""
    challenges = Challenge.objects.filter(company=company)
    apps = Application.objects.filter(challenge__company=company).select_related("engineer", "challenge")
    subs = Submission.objects.filter(challenge__company=company).exclude(status=Submission.Status.DRAFT)
    statuses = list(subs.values_list("status", flat=True))
    funnel = [
        ("Applied", apps.count()),
        ("Qualified", apps.exclude(status=Application.Status.APPLIED).count()),
        ("Submitted", len(statuses)),
        ("Accepted", statuses.count(Submission.Status.ACCEPTED)),
        ("Certified", Certificate.objects.filter(company=company).count()),
    ]
    per_challenge = (
        challenges.filter(status=Challenge.Status.PUBLISHED)
        .annotate(applicant_count=Count("applications"))
        .order_by("-applicant_count")
    )
    activity: list[dict[str, Any]] = [
        {"at": a.applied_at, "engineer_name": a.engineer.name, "text": f"applied to {a.challenge.title}"}
        for a in apps.order_by("-applied_at")[:8]
    ]
    events = SubmissionEvent.objects.filter(submission__challenge__company=company).exclude(status="draft")
    for e in events.select_related("submission__engineer", "submission__challenge").order_by("-at")[:8]:
        text = f"{e.status.replace('-', ' ')} · {e.submission.challenge.title}"
        activity.append({"at": e.at, "engineer_name": e.submission.engineer.name, "text": text})
    activity.sort(key=lambda row: row["at"], reverse=True)
    return {
        "published": challenges.filter(status=Challenge.Status.PUBLISHED).count(),
        "active_applications": apps.filter(
            status__in=[Application.Status.APPLIED, Application.Status.QUALIFIED, Application.Status.SUBMITTED]
        ).count(),
        "pending_qualification": apps.filter(status=Application.Status.APPLIED).count(),
        "in_review": sum(s in (Submission.Status.SUBMITTED, Submission.Status.UNDER_REVIEW) for s in statuses),
        "review_queue": statuses.count(Submission.Status.SUBMITTED),
        "shortlisted": PipelineEntry.objects.filter(company=company, stage="shortlisted").count(),
        "open_invitations": Invitation.objects.filter(entry__company=company).exclude(status="declined").count(),
        "funnel": [{"stage": stage, "value": value} for stage, value in funnel],
        "per_challenge": [{"title": c.title, "applicants": c.applicant_count} for c in per_challenge],
        "activity": activity[:8],
    }
