"""Delete all synthetic data. Only rows tied to synthetic users or flagged synthetic events are touched."""

from typing import Any

from django.contrib.auth import get_user_model
from django.db.models import Q

from ai.models import PredictionRun
from certificates.models import Certificate
from challenges.models import Challenge
from companies.models import Company
from events.models import Event
from recruitment.models import PipelineEntry
from submissions.models import Evaluation

User = get_user_model()


def purge() -> dict[str, int]:
    counts: dict[str, int] = {}
    synthetic_user_ids = list(User.objects.filter(is_synthetic=True).values_list("pk", flat=True))

    def delete(label: str, queryset: Any) -> None:
        """Counts the rows of the model named by label. Cascaded rows are deleted too, but not counted here."""
        _, per_model = queryset.delete()
        counts[label] = counts.get(label, 0) + per_model.get(queryset.model._meta.label, 0)

    delete("events", Event.objects.filter(is_synthetic=True))
    delete(
        "predictionruns",
        PredictionRun.objects.filter(
            kind__in=["rank", "skill_levels"], entity_id__in=[str(i) for i in synthetic_user_ids]
        ),
    )
    delete(
        "certificates",
        Certificate.objects.filter(
            Q(engineer__is_synthetic=True) | Q(reviewer__is_synthetic=True) | Q(company__owner__is_synthetic=True)
        ),
    )
    delete(
        "evaluations",
        Evaluation.objects.filter(
            Q(reviewer__is_synthetic=True)
            | Q(submission__engineer__is_synthetic=True)
            | Q(submission__challenge__company__owner__is_synthetic=True)
        ),
    )
    delete("challenges", Challenge.objects.filter(company__owner__is_synthetic=True))
    delete(
        "pipeline_entries",
        PipelineEntry.objects.filter(Q(company__owner__is_synthetic=True) | Q(engineer__is_synthetic=True)),
    )
    delete("companies", Company.objects.filter(owner__is_synthetic=True))
    delete("users", User.objects.filter(is_synthetic=True))
    return counts
