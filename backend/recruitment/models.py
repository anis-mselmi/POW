from django.conf import settings
from django.db import models


class PipelineEntry(models.Model):
    class Stage(models.TextChoices):
        QUALIFIED = "qualified"
        CHALLENGE_COMPLETED = "challenge-completed"
        SHORTLISTED = "shortlisted"
        INTERVIEW = "interview"
        OFFER = "offer"
        HIRED = "hired"
        REJECTED = "rejected"

    company = models.ForeignKey("companies.Company", on_delete=models.CASCADE, related_name="pipeline_entries")
    engineer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="pipeline_entries")
    challenge = models.ForeignKey(
        "challenges.Challenge", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    stage = models.CharField(max_length=24, choices=Stage.choices)
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["company", "engineer"], name="pipeline_company_engineer_uq")]
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return f"{self.engineer_id} at {self.company_id} [{self.stage}]"


class StageChange(models.Model):
    entry = models.ForeignKey(PipelineEntry, on_delete=models.CASCADE, related_name="history")
    from_stage = models.CharField(max_length=24, blank=True, default="")
    to_stage = models.CharField(max_length=24, choices=PipelineEntry.Stage.choices)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    actor_name = models.CharField(max_length=120)
    note = models.CharField(max_length=300, blank=True, default="")
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["at", "id"]

    def __str__(self) -> str:
        return f"{self.entry_id}: {self.from_stage} → {self.to_stage}"


class Invitation(models.Model):
    class Format(models.TextChoices):
        VIDEO = "video"
        ONSITE = "onsite"
        PHONE = "phone"

    class Status(models.TextChoices):
        PENDING = "pending"
        ACCEPTED = "accepted"
        DECLINED = "declined"

    entry = models.ForeignKey(PipelineEntry, on_delete=models.CASCADE, related_name="invitations")
    recruiter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    recruiter_name = models.CharField(max_length=120)
    scheduled_at = models.DateTimeField()
    format = models.CharField(max_length=10, choices=Format.choices)
    message = models.TextField(blank=True, default="")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Invitation {self.pk} [{self.status}]"


class Offer(models.Model):
    entry = models.ForeignKey(PipelineEntry, on_delete=models.CASCADE, related_name="offers")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    note = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"Offer for entry {self.entry_id}"
