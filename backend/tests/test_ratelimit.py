import json
from typing import Any

import pytest
from django.test import Client, RequestFactory
from pytest_django.fixtures import Settings as SettingsWrapper

from accounts.models import User
from core.ratelimit import RateLimited, client_ip, hit

pytestmark = pytest.mark.django_db


def post(client: Client, path: str, body: dict[str, Any], **extra: Any) -> Any:
    return client.post(path, data=json.dumps(body), content_type="application/json", **extra)


def test_login_is_limited_per_ip_with_retry_after(client: Client) -> None:
    User.objects.create_user(email="rl@example.com", name="Rate", password="a-long-password")
    statuses = [
        post(client, "/api/auth/login", {"email": f"x{i}@example.com", "password": "wrong-password"}).status_code
        for i in range(10)
    ]
    assert statuses == [401] * 10
    blocked = post(client, "/api/auth/login", {"email": "rl@example.com", "password": "a-long-password"})
    assert blocked.status_code == 429
    assert blocked.json()["error"] == "rate_limited"
    assert 0 < int(blocked["Retry-After"]) <= 60


def test_login_is_limited_per_email_across_addresses(client: Client) -> None:
    for i in range(20):
        response = post(
            client,
            "/api/auth/login",
            {"email": "target@example.com", "password": "wrong-password"},
            REMOTE_ADDR=f"10.0.{i // 200}.{i % 200}",
        )
        assert response.status_code == 401
    blocked = post(
        client, "/api/auth/login", {"email": "Target@Example.com", "password": "wrong"}, REMOTE_ADDR="10.9.9.9"
    )
    assert blocked.status_code == 429


def test_other_addresses_and_scopes_are_not_affected(client: Client) -> None:
    for _ in range(10):
        post(client, "/api/auth/login", {"email": "a@example.com", "password": "wrong-password"})
    other = post(client, "/api/auth/login", {"email": "a2@example.com", "password": "wrong"}, REMOTE_ADDR="10.1.1.1")
    assert other.status_code == 401
    assert client.get("/api/auth/csrf").status_code == 200


def test_disabled_rate_limit_never_blocks(settings: SettingsWrapper) -> None:
    settings.RATE_LIMIT_ENABLED = False
    for _ in range(5):
        hit("t", "k", limit=1, window=60)


def test_hit_raises_after_the_limit() -> None:
    hit("t", "k", limit=2, window=60)
    hit("t", "k", limit=2, window=60)
    with pytest.raises(RateLimited):
        hit("t", "k", limit=2, window=60)


def test_client_ip_uses_forwarded_for_only_behind_trusted_proxies(settings: SettingsWrapper) -> None:
    request = RequestFactory().get("/", REMOTE_ADDR="10.0.0.1", HTTP_X_FORWARDED_FOR="6.6.6.6, 203.0.113.7")
    settings.TRUSTED_PROXY_COUNT = 0
    assert client_ip(request) == "10.0.0.1"
    settings.TRUSTED_PROXY_COUNT = 1
    assert client_ip(request) == "203.0.113.7"
    settings.TRUSTED_PROXY_COUNT = 5
    assert client_ip(request) == "10.0.0.1"
