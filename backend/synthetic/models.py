from django.conf import settings
from django.db import models


class HiddenProfile(models.Model):
    """Ground truth of a synthetic engineer. Written by the generator only. No app code reads it."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="hidden_profile")
    true_skills = models.JSONField(default=dict)
    field_pref = models.CharField(max_length=40)
    difficulty_pref = models.PositiveSmallIntegerField()

    def __str__(self) -> str:
        return f"Hidden profile of {self.user_id}"
