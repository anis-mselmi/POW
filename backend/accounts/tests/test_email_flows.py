import json
import re
from collections.abc import Callable
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from django.core import mail, signing
from django.test import Client

from accounts import emails
from accounts.models import User
from accounts.roles import Role, grant
from moderation.models import AuditLog
from tests.factories import CompanyFactory, UserFactory

pytestmark = pytest.mark.django_db

Capture = Callable[..., Any]


def post(client: Client, path: str, body: dict[str, Any]) -> Any:
    return client.post(path, data=json.dumps(body), content_type="application/json")


def link_params(message: mail.EmailMessage, path: str) -> dict[str, str]:
    match = re.search(rf"https?://\S+{path}\?\S+", str(message.body))
    assert match, message.body
    return {k: v[0] for k, v in parse_qs(urlparse(match.group(0)).query).items()}


def test_register_sends_a_verification_link_that_verifies_once(
    client: Client, mailoutbox: list[Any], django_capture_on_commit_callbacks: Capture
) -> None:
    with django_capture_on_commit_callbacks(execute=True):
        response = post(
            client,
            "/api/auth/register",
            {"name": "Salma", "email": "salma@example.com", "password": "a-long-password", "role": "engineer"},
        )
    assert response.json()["user"]["email_verified"] is False
    assert len(mailoutbox) == 1 and mailoutbox[0].to == ["salma@example.com"]
    token = link_params(mailoutbox[0], "/verify-email")["token"]
    verified = post(Client(), "/api/auth/verify-email", {"token": token})
    assert verified.json() == {"ok": True, "email": "salma@example.com"}
    assert client.get("/api/auth/me").json()["user"]["email_verified"] is True
    assert post(Client(), "/api/auth/verify-email", {"token": token}).status_code == 200
    assert AuditLog.objects.filter(action="auth.email_verified").count() == 1


def test_verification_token_is_rejected_when_tampered_expired_or_email_changed(settings: Any) -> None:
    user = UserFactory(email_verified_at=None)
    token = emails.verification_token(user)
    assert post(Client(), "/api/auth/verify-email", {"token": token + "x"}).status_code == 400
    user.email = "changed@example.com"
    user.save()
    assert post(Client(), "/api/auth/verify-email", {"token": token}).json()["error"] == "invalid_token"
    old = signing.dumps({"u": user.pk, "e": user.email}, salt=emails.VERIFY_SALT)
    settings.SECRET_KEY = "another-secret-key-for-this-test-only-0123456789"
    assert post(Client(), "/api/auth/verify-email", {"token": old}).status_code == 400


def test_resend_only_for_signed_in_unverified_users(
    mailoutbox: list[Any], django_capture_on_commit_callbacks: Capture
) -> None:
    assert Client().post("/api/auth/verify-email/resend").status_code == 401
    unverified = UserFactory(email_verified_at=None)
    client = Client()
    client.force_login(unverified)
    with django_capture_on_commit_callbacks(execute=True):
        assert client.post("/api/auth/verify-email/resend").json() == {"ok": True}
    assert len(mailoutbox) == 1
    verified = UserFactory()
    other = Client()
    other.force_login(verified)
    with django_capture_on_commit_callbacks(execute=True):
        other.post("/api/auth/verify-email/resend")
    assert len(mailoutbox) == 1


def test_password_reset_answers_the_same_for_unknown_and_synthetic_addresses(
    mailoutbox: list[Any], django_capture_on_commit_callbacks: Capture
) -> None:
    UserFactory(email="seed@example.com", is_synthetic=True)
    with django_capture_on_commit_callbacks(execute=True):
        unknown = post(Client(), "/api/auth/password-reset", {"email": "nobody@example.com"})
        synthetic = post(Client(), "/api/auth/password-reset", {"email": "seed@example.com"})
    assert unknown.json() == synthetic.json() == {"ok": True}
    assert mailoutbox == []


def test_password_reset_link_sets_a_new_password_once_and_ends_other_sessions(
    mailoutbox: list[Any], django_capture_on_commit_callbacks: Capture
) -> None:
    user = User.objects.create_user(email="reset@example.com", name="Reset", password="old-password-123")
    other_session = Client()
    other_session.force_login(user)
    assert other_session.get("/api/auth/me").json()["user"] is not None
    with django_capture_on_commit_callbacks(execute=True):
        post(Client(), "/api/auth/password-reset", {"email": "Reset@Example.com"})
    params = link_params(mailoutbox[0], "/reset-password")
    weak = post(Client(), "/api/auth/password-reset/confirm", {**params, "password": "1234567890"})
    assert weak.status_code == 400 and weak.json()["error"] == "weak_password"
    done = post(Client(), "/api/auth/password-reset/confirm", {**params, "password": "a-brand-new-passphrase"})
    assert done.json() == {"ok": True}
    user.refresh_from_db()
    assert user.check_password("a-brand-new-passphrase")
    assert user.email_verified_at is not None
    assert other_session.get("/api/auth/me").json()["user"] is None
    again = post(Client(), "/api/auth/password-reset/confirm", {**params, "password": "yet-another-passphrase"})
    assert again.json()["error"] == "invalid_token"
    login = post(Client(), "/api/auth/login", {"email": "reset@example.com", "password": "a-brand-new-passphrase"})
    assert login.status_code == 200


def test_password_reset_is_rate_limited_per_address(django_capture_on_commit_callbacks: Capture) -> None:
    UserFactory(email="spam@example.com")
    with django_capture_on_commit_callbacks(execute=True):
        codes = [
            post(
                Client(REMOTE_ADDR=f"10.2.0.{i}"), "/api/auth/password-reset", {"email": "spam@example.com"}
            ).status_code
            for i in range(4)
        ]
    assert codes == [200, 200, 200, 429]


def test_bad_uid_is_an_invalid_token() -> None:
    response = post(
        Client(), "/api/auth/password-reset/confirm", {"uid": "!!", "token": "x", "password": "a-long-pass-1"}
    )
    assert response.json()["error"] == "invalid_token"


def test_company_verification_needs_a_verified_owner_email() -> None:
    owner = UserFactory(email_verified_at=None)
    grant(owner, Role.COMPANY)
    CompanyFactory(owner=owner)
    client = Client()
    client.force_login(owner)
    response = client.post("/api/company/verification/submit")
    assert response.status_code == 400
    assert response.json()["error"] == "email_unverified"


def test_mail_failure_is_logged_not_raised(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, django_capture_on_commit_callbacks: Capture
) -> None:
    def boom(self: object, fail_silently: bool = False) -> int:
        raise OSError("smtp down")

    monkeypatch.setattr(mail.EmailMessage, "send", boom)
    with django_capture_on_commit_callbacks(execute=True):
        response = post(
            Client(),
            "/api/auth/register",
            {"name": "Omar", "email": "omar@example.com", "password": "a-long-password", "role": "engineer"},
        )
    assert response.status_code == 200
    assert "not sent" in caplog.text and "omar@example.com" not in caplog.text
