import uuid
from datetime import datetime
from typing import Any

from django.utils import timezone
from pow_ml.events import Event as EventEnvelope
from pow_ml.events import EventType, validate_payload

from .models import Event


def log_event(
    event_type: EventType,
    *,
    actor_id: str,
    entity_id: str,
    payload: dict[str, Any],
    model_version: str | None = None,
    created_at: datetime | None = None,
) -> Event:
    envelope = EventEnvelope(
        id=uuid.uuid4().hex,
        type=event_type,
        actor_id=str(actor_id),
        entity_id=str(entity_id),
        model_version=model_version,
        created_at=created_at or timezone.now(),
        payload=payload,
    )
    validated = validate_payload(envelope)
    return Event.objects.create(
        id=uuid.UUID(envelope.id),
        type=event_type.value,
        actor_id=envelope.actor_id,
        entity_id=envelope.entity_id,
        model_version=model_version or "",
        payload=validated.model_dump(mode="json"),
        created_at=envelope.created_at,
    )
