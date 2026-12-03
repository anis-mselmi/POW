import json
from typing import Any

import pytest
from django.test import Client

from accounts.models import EngineerProfile
from accounts.roles import Role, grant
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def signed_in(role: Role) -> Client:
    user = UserFactory()
    grant(user, role)
    client = Client()
    client.force_login(user)
    return client


def put(client: Client, body: dict[str, Any]) -> Any:
    return client.put("/api/engineer/profile", data=json.dumps(body), content_type="application/json")


def test_anonymous_cannot_read_profile() -> None:
    assert Client().get("/api/engineer/profile").status_code == 401


def test_company_users_cannot_use_engineer_profile() -> None:
    client = signed_in(Role.COMPANY)
    assert client.get("/api/engineer/profile").status_code == 403
    assert put(client, {}).status_code == 403


def test_first_read_creates_default_profile_with_no_hours() -> None:
    client = signed_in(Role.ENGINEER)
    body = client.get("/api/engineer/profile").json()
    assert body["availability"] == "open-to-work"
    assert body["availability_hours_per_week"] is None
    assert body["preferred_difficulty"] == "intermediate"
    assert EngineerProfile.objects.count() == 1


def test_hours_and_category_are_stored_independently() -> None:
    client = signed_in(Role.ENGINEER)
    response = put(
        client,
        {
            "headline": "  Backend engineer  ",
            "specialization": "Backend",
            "availability": "freelance",
            "availability_hours_per_week": 12,
            "preferred_difficulty": "advanced",
            "interests": ["Backend", " DevOps "],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["headline"] == "Backend engineer"
    assert body["availability"] == "freelance"
    assert body["availability_hours_per_week"] == 12
    assert body["interests"] == ["Backend", "DevOps"]
    assert client.get("/api/engineer/profile").json()["availability_hours_per_week"] == 12


@pytest.mark.parametrize("hours", [-1, 169])
def test_hours_outside_zero_to_168_are_rejected(hours: int) -> None:
    client = signed_in(Role.ENGINEER)
    response = put(client, {"availability_hours_per_week": hours})
    assert response.status_code == 400
    assert response.json()["error"] == "validation"


def test_hours_may_be_cleared_back_to_unknown() -> None:
    client = signed_in(Role.ENGINEER)
    put(client, {"availability_hours_per_week": 20})
    response = put(client, {"availability_hours_per_week": None})
    assert response.json()["availability_hours_per_week"] is None


def test_blank_interest_is_rejected() -> None:
    client = signed_in(Role.ENGINEER)
    response = put(client, {"interests": ["Backend", "   "]})
    assert response.status_code == 400
    assert response.json()["message"].startswith("interests:")


def test_unknown_availability_value_is_rejected() -> None:
    client = signed_in(Role.ENGINEER)
    assert put(client, {"availability": "retired"}).status_code == 400
