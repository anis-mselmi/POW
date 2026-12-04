from django.conf import settings
from django.db import models


class PredictionRun(models.Model):
    class Kind(models.TextChoices):
        RANK = "rank"
        RANK_CANDIDATES = "rank_candidates"
        SCORE = "score"
        SKILL_LEVELS = "skill_levels"
        SHADOW = "shadow"

    class Status(models.TextChoices):
        OK = "ok"
        SKIPPED = "skipped"
        ERROR = "error"

    kind = models.CharField(max_length=20, choices=Kind.choices)
    source = models.CharField(max_length=10)
    model_version = models.CharField(max_length=64, blank=True, default="")
    served_by_fallback = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OK)
    entity_id = models.CharField(max_length=64, blank=True, default="")
    note = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["created_at"], name="prediction_run_created_idx")]

    def __str__(self) -> str:
        return f"{self.kind} via {self.source} [{self.status}]"


class SkillLevel(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="skill_levels")
    skill = models.CharField(max_length=40)
    level = models.FloatField()
    source = models.CharField(max_length=10)
    model_version = models.CharField(max_length=64)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "skill"], name="skill_level_user_skill_uq")]
        ordering = ["skill"]

    def __str__(self) -> str:
        return f"{self.user_id} {self.skill} {self.level:.2f}"


class DraftScore(models.Model):
    submission = models.ForeignKey("submissions.Submission", on_delete=models.CASCADE, related_name="draft_scores")
    scores = models.JSONField(default=dict)
    confidence = models.FloatField(null=True, blank=True)
    source = models.CharField(max_length=10)
    model_version = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"Draft for submission {self.submission_id} via {self.source}"
