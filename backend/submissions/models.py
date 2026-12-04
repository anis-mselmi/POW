from django.conf import settings
from django.db import models


class Submission(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft"
        SUBMITTED = "submitted"
        UNDER_REVIEW = "under-review"
        REVISION_REQUESTED = "revision-requested"
        ACCEPTED = "accepted"
        REJECTED = "rejected"

    challenge = models.ForeignKey("challenges.Challenge", on_delete=models.CASCADE, related_name="submissions")
    engineer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="submissions")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    pr_url = models.URLField(max_length=500, blank=True, default="")
    repo_url = models.URLField(max_length=500, blank=True, default="")
    figma_url = models.URLField(max_length=500, blank=True, default="")
    explanation = models.TextField(blank=True, default="")
    supporting_links = models.JSONField(default=list)
    milestones_done = models.ManyToManyField("challenges.Milestone", blank=True, related_name="+")
    submitted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["challenge", "engineer"], name="submission_once_uq")]

    def __str__(self) -> str:
        return f"Submission {self.pk} for challenge {self.challenge_id} [{self.status}]"


class SubmissionEvent(models.Model):
    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name="history")
    status = models.CharField(max_length=20, choices=Submission.Status.choices)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    actor_name = models.CharField(max_length=120)
    note = models.CharField(max_length=200, blank=True, default="")
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["at", "id"]

    def __str__(self) -> str:
        return f"{self.submission_id} → {self.status}"


class EvidenceCheck(models.Model):
    class Kind(models.TextChoices):
        GITHUB_PR = "github-pr"
        FIGMA_FILE = "figma-file"
        ERROR = "error"

    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name="evidence_checks")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    url = models.URLField(max_length=500)
    result = models.JSONField(default=dict)
    checked_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-checked_at"]

    def __str__(self) -> str:
        return f"{self.kind} check of {self.url}"


class Evaluation(models.Model):
    class Decision(models.TextChoices):
        ACCEPTED = "accepted"
        REVISION_REQUESTED = "revision-requested"
        REJECTED = "rejected"

    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name="evaluations")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    scores = models.JSONField(default=dict)
    feedback = models.TextField()
    decision = models.CharField(max_length=20, choices=Decision.choices)
    recommend_interview = models.BooleanField(default=False)
    draft = models.JSONField(null=True, blank=True)
    overridden = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"Evaluation of submission {self.submission_id}: {self.decision}"


RUBRIC_KEYS = ("correctness", "code_quality", "problem_solving", "testing", "documentation", "communication")
