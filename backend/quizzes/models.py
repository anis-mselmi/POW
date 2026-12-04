from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class QuizBank(models.Model):
    id = models.CharField(primary_key=True, max_length=64)
    topic = models.CharField(max_length=40)
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    time_limit_seconds = models.PositiveIntegerField(default=480)
    passing_score = models.PositiveSmallIntegerField(default=70, validators=[MaxValueValidator(100)])
    max_attempts = models.PositiveSmallIntegerField(default=3, validators=[MinValueValidator(1)])

    class Meta:
        ordering = ["topic"]

    def __str__(self) -> str:
        return self.title


class Question(models.Model):
    class Type(models.TextChoices):
        SINGLE = "single"
        MULTIPLE = "multiple"
        CODE = "code"

    id = models.CharField(primary_key=True, max_length=80)
    bank = models.ForeignKey(QuizBank, on_delete=models.CASCADE, related_name="questions")
    position = models.PositiveSmallIntegerField()
    type = models.CharField(max_length=10, choices=Type.choices)
    prompt = models.TextField()
    code = models.TextField(blank=True, default="")
    options = models.JSONField(default=list)
    correct = models.JSONField(default=list)
    explanation = models.TextField(blank=True, default="")
    skill = models.CharField(max_length=40)
    difficulty = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])

    class Meta:
        ordering = ["bank_id", "position"]
        constraints = [models.UniqueConstraint(fields=["bank", "position"], name="question_bank_position_uq")]

    def __str__(self) -> str:
        return self.id


class QuizAttempt(models.Model):
    challenge = models.ForeignKey("challenges.Challenge", on_delete=models.CASCADE, related_name="quiz_attempts")
    bank = models.ForeignKey(QuizBank, on_delete=models.PROTECT, related_name="attempts")
    engineer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="quiz_attempts")
    started_at = models.DateTimeField()
    deadline_at = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    timed_out = models.BooleanField(default=False)
    score = models.PositiveSmallIntegerField(null=True, blank=True)
    correct_count = models.PositiveSmallIntegerField(default=0)
    total = models.PositiveSmallIntegerField(default=0)
    passed = models.BooleanField(default=False)

    class Meta:
        ordering = ["started_at"]
        indexes = [models.Index(fields=["challenge", "engineer"], name="quiz_attempt_lookup_idx")]

    def __str__(self) -> str:
        return f"Attempt {self.pk} by {self.engineer_id} on challenge {self.challenge_id}"


class QuizAnswer(models.Model):
    attempt = models.ForeignKey(QuizAttempt, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey(Question, on_delete=models.PROTECT, related_name="+")
    selected = models.JSONField(default=list)
    correct = models.BooleanField(default=False)
    time_ms = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["attempt", "question"], name="quiz_answer_once_uq")]

    def __str__(self) -> str:
        return f"{self.question_id} in attempt {self.attempt_id}"
