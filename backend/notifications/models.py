from django.conf import settings
from django.db import models


class Notification(models.Model):
    class Kind(models.TextChoices):
        APPLICATION = "application"
        QUIZ = "quiz"
        UNLOCK = "unlock"
        SUBMISSION = "submission"
        FEEDBACK = "feedback"
        ACCEPTED = "accepted"
        CERTIFICATE = "certificate"
        INTERVIEW = "interview"
        RECRUITMENT = "recruitment"
        MODERATION = "moderation"
        SYSTEM = "system"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=200)
    body = models.CharField(max_length=500)
    link = models.CharField(max_length=300, blank=True, default="")
    read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["user", "read"], name="notification_user_read_idx")]

    def __str__(self) -> str:
        return f"{self.title} → {self.user_id}"
