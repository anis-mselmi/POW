"""Delete all synthetic data. Only rows tied to synthetic users or flagged synthetic events are touched."""

from typing import Any

from django.contrib.auth import get_user_model
from django.db.models import Q, QuerySet

from ai.models import PredictionRun
from certificates.models import Certificate
from challenges.models import Challenge
from companies.models import Company, VerificationEvidence, VerificationRequest
from events.models import Event
from recruitment.models import Invitation, Offer, PipelineEntry
from submissions.models import Evaluation

User = get_user_model()


def _counter(counts: dict[str, int]) -> Any:
    def delete(label: str, queryset: Any) -> None:
        """Counts the rows of the model named by label. Cascaded rows are deleted too, but not counted here."""
        _, per_model = queryset.delete()
        counts[label] = counts.get(label, 0) + per_model.get(queryset.model._meta.label, 0)

    return delete


def delete_users(users: QuerySet[Any]) -> dict[str, int]:
    """Delete the given users and everything that belongs to them, in an order the protected keys allow."""
    counts: dict[str, int] = {}
    delete = _counter(counts)
    ids = list(users.values_list("pk", flat=True))
    owned = Q(company__owner_id__in=ids)
    delete("certificates", Certificate.objects.filter(Q(engineer_id__in=ids) | Q(reviewer_id__in=ids) | owned))
    delete(
        "evaluations",
        Evaluation.objects.filter(
            Q(reviewer_id__in=ids)
            | Q(submission__engineer_id__in=ids)
            | Q(submission__challenge__company__owner_id__in=ids)
        ),
    )
    delete("invitations", Invitation.objects.filter(recruiter_id__in=ids))
    delete("offers", Offer.objects.filter(created_by_id__in=ids))
    delete("pipeline_entries", PipelineEntry.objects.filter(owned | Q(engineer_id__in=ids)))
    delete("challenges", Challenge.objects.filter(Q(company__owner_id__in=ids) | Q(created_by_id__in=ids)))
    delete("verification_evidence", VerificationEvidence.objects.filter(Q(uploaded_by_id__in=ids) | owned))
    delete("verification_requests", VerificationRequest.objects.filter(Q(submitted_by_id__in=ids) | owned))
    delete("companies", Company.objects.filter(owner_id__in=ids))
    delete("users", User.objects.filter(pk__in=ids))
    return counts


def purge() -> dict[str, int]:
    counts: dict[str, int] = {}
    delete = _counter(counts)
    synthetic = User.objects.filter(is_synthetic=True)
    delete("events", Event.objects.filter(is_synthetic=True))
    delete(
        "predictionruns",
        PredictionRun.objects.filter(
            kind__in=["rank", "skill_levels"], entity_id__in=[str(i) for i in synthetic.values_list("pk", flat=True)]
        ),
    )
    for label, value in delete_users(synthetic).items():
        counts[label] = counts.get(label, 0) + value
    return counts
