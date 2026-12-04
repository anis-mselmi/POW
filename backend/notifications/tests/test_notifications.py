import json
from typing import Any

import pytest
from django.core.management import call_command
from django.test import Client

from notifications.models import Notification
from notifications.services import notify
from tests.factories import ChallengeFactory, UserFactory, engineer

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _seed_banks() -> None:
    call_command("seed_quizzes")


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def test_notify_dedupes_recipients_and_accepts_ids_or_users() -> None:
    user = UserFactory()
    notify([user, user.pk, None], kind="system", title="Welcome", body="Hello")
    assert Notification.objects.filter(user=user).count() == 1


def test_list_and_mark_read_only_touch_own_notifications() -> None:
    mine = UserFactory()
    other = UserFactory()
    notify([mine], kind="system", title="Mine", body="a")
    notify([other], kind="system", title="Theirs", body="b")
    client = as_user(mine)
    listed = client.get("/api/notifications").json()
    assert [n["title"] for n in listed] == ["Mine"]
    marked = client.post("/api/notifications/read", data=json.dumps({"all": True}), content_type="application/json")
    assert marked.json() == {"updated": 1}
    assert Notification.objects.get(user=other).read is False


def test_applying_notifies_the_engineer_and_company_owner() -> None:
    challenge = ChallengeFactory()
    candidate = engineer()
    response = as_user(candidate).post(
        f"/api/challenges/{challenge.pk}/apply", data=json.dumps({}), content_type="application/json"
    )
    assert response.status_code == 200
    assert Notification.objects.filter(user=candidate, kind="application", title="Application submitted").exists()
    assert Notification.objects.filter(
        user=challenge.company.owner, kind="application", title="New application"
    ).exists()


def test_anonymous_notifications_are_refused() -> None:
    assert Client().get("/api/notifications").status_code == 401
