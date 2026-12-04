import uuid

from django.db import models


class Event(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    type = models.CharField(max_length=40)
    actor_id = models.CharField(max_length=64)
    entity_id = models.CharField(max_length=64)
    model_version = models.CharField(max_length=64, blank=True, default="")
    payload = models.JSONField(default=dict)
    created_at = models.DateTimeField()
    is_synthetic = models.BooleanField(default=False, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["type", "created_at"], name="event_type_created_idx"),
            models.Index(fields=["actor_id"], name="event_actor_idx"),
            models.Index(fields=["entity_id"], name="event_entity_idx"),
            models.Index(fields=["model_version"], name="event_model_version_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.type} by {self.actor_id} on {self.entity_id}"
