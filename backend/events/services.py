import uuid
from datetime import datetime
from typing import Any

from django.utils import timezone
from pow_ml.events import Event as EventEnvelope
from pow_ml.events import EventType, validate_payload

from accounts.models import User

from .models import Event


def log_event(
    event_type: EventType,
    *,
    actor_id: str,
    entity_id: str,
    payload: dict[str, Any],
    model_version: str | None = None,
    created_at: datetime | None = None,
    is_synthetic: bool | None = None,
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
    synthetic = is_synthetic if is_synthetic is not None else _actor_is_synthetic(actor_id)
    return Event.objects.create(
        id=uuid.UUID(envelope.id),
        type=event_type.value,
        actor_id=envelope.actor_id,
        entity_id=envelope.entity_id,
        model_version=model_version or "",
        payload=validated.model_dump(mode="json"),
        created_at=envelope.created_at,
        is_synthetic=synthetic,
    )


def _actor_is_synthetic(actor_id: str) -> bool:
    return User.objects.filter(pk=actor_id, is_synthetic=True).exists() if str(actor_id).isdigit() else False
