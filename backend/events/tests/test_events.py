import pytest
from pow_ml.events import EventType

from events.models import Event
from events.services import log_event

pytestmark = pytest.mark.django_db


def test_valid_payload_is_stored_in_validated_form() -> None:
    event = log_event(EventType.CHALLENGE_SAVED, actor_id="7", entity_id="3", payload={"saved": True})
    stored = Event.objects.get(pk=event.pk)
    assert stored.type == "challenge_saved"
    assert stored.payload == {"saved": True}
    assert stored.actor_id == "7"
    assert stored.entity_id == "3"


def test_payload_with_unknown_field_is_refused_and_not_stored() -> None:
    with pytest.raises(ValueError):
        log_event(EventType.CHALLENGE_SAVED, actor_id="7", entity_id="3", payload={"saved": True, "email": "x@y.z"})
    assert Event.objects.count() == 0


def test_missing_required_field_is_refused() -> None:
    with pytest.raises(ValueError):
        log_event(EventType.QUIZ_ANSWER, actor_id="7", entity_id="9", payload={"question_id": "q1"})
    assert Event.objects.count() == 0


def test_model_version_is_optional_and_stored_when_given() -> None:
    event = log_event(
        EventType.CHALLENGE_VIEWED, actor_id="1", entity_id="2", payload={"source": "detail"}, model_version="rules-1"
    )
    assert Event.objects.get(pk=event.pk).model_version == "rules-1"
