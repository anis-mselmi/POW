from django.conf import settings
from django.db import models

from quizzes.models import QuizBank


class Challenge(models.Model):
    class Field(models.TextChoices):
        BACKEND = "Backend"
        FRONTEND = "Frontend"
        FULL_STACK = "Full-stack"
        DATA_ML = "Data & ML"
        DEVOPS = "DevOps & Cloud"
        PRODUCT_DESIGN = "Product Design"
        QA = "QA & Testing"
        MOBILE = "Mobile"

    class Category(models.TextChoices):
        HIRING = "hiring"
        PAID = "paid"
        OPEN_SOURCE = "open-source"

    class Difficulty(models.TextChoices):
        BEGINNER = "beginner"
        INTERMEDIATE = "intermediate"
        ADVANCED = "advanced"
        EXPERT = "expert"

    class CompensationType(models.TextChoices):
        PAID = "paid"
        UNPAID = "unpaid"
        BOUNTY = "bounty"

    class Currency(models.TextChoices):
        EUR = "EUR"
        USD = "USD"
        TND = "TND"

    class Status(models.TextChoices):
        DRAFT = "draft"
        PUBLISHED = "published"
        ARCHIVED = "archived"

    company = models.ForeignKey("companies.Company", on_delete=models.CASCADE, related_name="challenges")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    title = models.CharField(max_length=200)
    summary = models.CharField(max_length=400)
    description = models.TextField()
    field = models.CharField(max_length=40, choices=Field.choices)
    category = models.CharField(max_length=20, choices=Category.choices)
    difficulty = models.CharField(max_length=20, choices=Difficulty.choices)
    technologies = models.JSONField(default=list)
    estimated_hours = models.PositiveIntegerField(default=0)
    max_effort_hours = models.PositiveIntegerField(default=0)
    compensation_type = models.CharField(max_length=10, choices=CompensationType.choices)
    compensation_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    compensation_currency = models.CharField(max_length=3, choices=Currency.choices, default=Currency.EUR)
    deadline = models.DateTimeField()
    quiz = models.ForeignKey(QuizBank, on_delete=models.PROTECT, related_name="challenges")
    requirements = models.JSONField(default=list)
    evaluation_criteria = models.JSONField(default=list)
    submission_instructions = models.JSONField(default=list)
    reference_repo = models.URLField(max_length=300, blank=True, default="")
    reference_figma = models.URLField(max_length=300, blank=True, default="")
    recruitment_opportunity = models.BooleanField(default=False)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "deadline"], name="challenge_status_deadline_idx")]

    def __str__(self) -> str:
        return self.title


class Milestone(models.Model):
    challenge = models.ForeignKey(Challenge, on_delete=models.CASCADE, related_name="milestones")
    position = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=200)

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["challenge", "position"], name="milestone_position_uq")]

    def __str__(self) -> str:
        return self.title


class Application(models.Model):
    class Status(models.TextChoices):
        APPLIED = "applied"
        QUALIFIED = "qualified"
        SUBMITTED = "submitted"
        COMPLETED = "completed"
        NOT_SELECTED = "not-selected"
        WITHDRAWN = "withdrawn"

    challenge = models.ForeignKey(Challenge, on_delete=models.CASCADE, related_name="applications")
    engineer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="applications")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.APPLIED)
    motivation = models.TextField(blank=True, default="")
    applied_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    source_session_id = models.UUIDField(
        null=True, blank=True, db_index=True, help_text="The /matches session the application came from."
    )

    class Meta:
        constraints = [models.UniqueConstraint(fields=["challenge", "engineer"], name="application_once_uq")]

    def __str__(self) -> str:
        return f"{self.engineer_id} applied to {self.challenge_id} [{self.status}]"


class SavedChallenge(models.Model):
    challenge = models.ForeignKey(Challenge, on_delete=models.CASCADE, related_name="saves")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_challenges")
    saved_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["challenge", "user"], name="saved_challenge_once_uq")]

    def __str__(self) -> str:
        return f"{self.user_id} saved {self.challenge_id}"
