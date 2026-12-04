from django.conf import settings
from django.db import models


class Certificate(models.Model):
    class Status(models.TextChoices):
        VALID = "valid"
        REVOKED = "revoked"

    submission = models.OneToOneField("submissions.Submission", on_delete=models.PROTECT, related_name="certificate")
    engineer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="certificates")
    company = models.ForeignKey("companies.Company", on_delete=models.PROTECT, related_name="certificates")
    challenge = models.ForeignKey("challenges.Challenge", on_delete=models.PROTECT, related_name="certificates")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    public_id = models.CharField(max_length=20, unique=True)
    challenge_title = models.CharField(max_length=200)
    summary = models.CharField(max_length=240)
    technologies = models.JSONField(default=list)
    reviewer_name = models.CharField(max_length=120)
    overall_score = models.PositiveSmallIntegerField()
    verification_code = models.CharField(max_length=32)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.VALID)
    issued_at = models.DateTimeField()

    class Meta:
        ordering = ["-issued_at"]

    def __str__(self) -> str:
        return f"{self.public_id} for {self.challenge_title}"
