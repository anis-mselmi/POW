from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="audit_entries"
    )
    action = models.CharField(max_length=80)
    subject_type = models.CharField(max_length=40, blank=True, default="")
    subject_id = models.CharField(max_length=64, blank=True, default="")
    details = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["-created_at"], name="audit_created_idx")]

    def __str__(self) -> str:
        return f"{self.action} ({self.subject_type}:{self.subject_id})"


class FraudFlag(models.Model):
    class Risk(models.TextChoices):
        LOW = "low"
        MEDIUM = "medium"
        HIGH = "high"

    class Status(models.TextChoices):
        OPEN = "open"
        INVESTIGATING = "investigating"
        CONFIRMED = "confirmed"
        DISMISSED = "dismissed"

    subject_type = models.CharField(max_length=20)
    subject_id = models.CharField(max_length=64)
    subject_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="fraud_flags"
    )
    rule = models.CharField(max_length=80)
    risk = models.CharField(max_length=10, choices=Risk.choices)
    reason = models.TextField()
    evidence = models.JSONField(default=dict)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    appeal_text = models.TextField(blank=True, default="")
    appealed_at = models.DateTimeField(null=True, blank=True)
    resolution_note = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="reviewed_flags"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["rule", "subject_type", "subject_id"], name="fraud_flag_dedupe_uq"),
        ]
        indexes = [models.Index(fields=["subject_type", "subject_id"], name="fraud_flag_subject_idx")]

    def __str__(self) -> str:
        return f"{self.rule} on {self.subject_type}:{self.subject_id} [{self.status}]"
