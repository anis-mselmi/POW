import json
from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from accounts.roles import Role, has_role
from moderation.models import AuditLog

pytestmark = pytest.mark.django_db


def post(client: Client, path: str, body: dict[str, Any]) -> Any:
    return client.post(path, data=json.dumps(body), content_type="application/json")


def test_register_engineer_creates_session_and_engineer_role(client: Client) -> None:
    response = post(
        client,
        "/api/auth/register",
        {"name": "Yasmine", "email": "Yasmine@Example.com", "password": "a-long-password", "role": "engineer"},
    )
    assert response.status_code == 200
    body = response.json()["user"]
    assert body["email"] == "yasmine@example.com"
    assert body["roles"] == ["engineer"]
    user = User.objects.get(email="yasmine@example.com")
    assert user.password.startswith("argon2")
    assert has_role(user, Role.ENGINEER)


def test_register_rejects_duplicate_email_case_insensitively(client: Client) -> None:
    User.objects.create_user(email="dup@example.com", name="First", password="a-long-password")
    response = post(
        client,
        "/api/auth/register",
        {"name": "Second", "email": "DUP@example.com", "password": "a-long-password", "role": "engineer"},
    )
    assert response.status_code == 409
    assert response.json() == {"error": "email_taken", "message": "An account with this email already exists"}


def test_register_rejects_admin_or_reviewer_roles(client: Client) -> None:
    response = post(
        client,
        "/api/auth/register",
        {"name": "Eve", "email": "eve@example.com", "password": "a-long-password", "role": "admin"},
    )
    assert response.status_code == 400
    assert response.json()["error"] == "validation"
    assert not User.objects.filter(email="eve@example.com").exists()


def test_register_rejects_short_password_with_field_message(client: Client) -> None:
    response = post(
        client,
        "/api/auth/register",
        {"name": "Yas", "email": "yas@example.com", "password": "short", "role": "engineer"},
    )
    assert response.status_code == 400
    assert response.json()["message"].startswith("password:")


def test_admin_emails_are_granted_admin_regardless_of_requested_role(client: Client, settings: Any) -> None:
    settings.ADMIN_EMAILS = ["root@example.com"]
    response = post(
        client,
        "/api/auth/register",
        {"name": "Root", "email": "root@example.com", "password": "a-long-password", "role": "company"},
    )
    assert response.json()["user"]["roles"] == ["admin"]
    assert User.objects.get(email="root@example.com").is_staff


def test_login_success_and_bad_credentials_are_audited_without_password(client: Client) -> None:
    User.objects.create_user(email="login@example.com", name="Login", password="a-long-password")
    bad = post(client, "/api/auth/login", {"email": "login@example.com", "password": "wrong-password-here"})
    assert bad.status_code == 401
    assert bad.json() == {"error": "bad_credentials", "message": "Incorrect email or password"}
    failed = AuditLog.objects.get(action="auth.login_failed")
    assert failed.details == {"email": "login@example.com"}
    assert "wrong-password-here" not in json.dumps(failed.details)

    good = post(client, "/api/auth/login", {"email": "login@example.com", "password": "a-long-password"})
    assert good.status_code == 200
    assert good.json()["user"]["email"] == "login@example.com"
    assert AuditLog.objects.filter(action="auth.login").exists()


def test_me_is_null_when_anonymous_and_logout_clears_session(client: Client) -> None:
    assert client.get("/api/auth/me").json() == {"user": None}
    User.objects.create_user(email="out@example.com", name="Out", password="a-long-password")
    post(client, "/api/auth/login", {"email": "out@example.com", "password": "a-long-password"})
    assert client.get("/api/auth/me").json()["user"]["email"] == "out@example.com"
    assert client.post("/api/auth/logout").json() == {"ok": True}
    assert client.get("/api/auth/me").json() == {"user": None}


def test_state_changing_requests_require_csrf_token() -> None:
    strict = Client(enforce_csrf_checks=True)
    rejected = post(
        strict,
        "/api/auth/register",
        {"name": "No Token", "email": "tok@example.com", "password": "a-long-password", "role": "engineer"},
    )
    assert rejected.status_code == 403

    token = strict.get("/api/auth/csrf").json()["csrf_token"]
    accepted = strict.post(
        "/api/auth/register",
        data=json.dumps(
            {"name": "With Token", "email": "tok2@example.com", "password": "a-long-password", "role": "engineer"}
        ),
        content_type="application/json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert accepted.status_code == 200
