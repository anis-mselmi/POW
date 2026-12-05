import re

import pytest
from django.test import Client
from pytest_django.fixtures import Settings as SettingsWrapper

from core.headers import ADMIN_CSP, API_CSP, policy_for
from pow.settings import prod

pytestmark = pytest.mark.django_db


def test_api_responses_deny_everything_and_disable_browser_features(client: Client) -> None:
    response = client.get("/api/health")
    assert response["Content-Security-Policy"] == API_CSP
    assert "camera=()" in response["Permissions-Policy"]
    assert response["X-Content-Type-Options"] == "nosniff"


def test_errors_carry_the_policy_too(client: Client) -> None:
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response["Content-Security-Policy"] == API_CSP


def test_admin_gets_a_same_origin_policy(client: Client) -> None:
    response = client.get("/admin/login/")
    assert response["Content-Security-Policy"] == ADMIN_CSP
    assert "'unsafe-eval'" not in ADMIN_CSP


def test_api_docs_are_exempt_only_in_debug(settings: SettingsWrapper) -> None:
    settings.DEBUG = True
    assert policy_for("/api/docs") is None
    settings.DEBUG = False
    assert policy_for("/api/docs") == API_CSP


def test_session_cookie_is_http_only_and_same_site(client: Client, settings: SettingsWrapper) -> None:
    assert settings.SESSION_COOKIE_HTTPONLY is True
    assert settings.SESSION_COOKIE_SAMESITE == "Lax"
    assert settings.CSRF_COOKIE_SAMESITE == "Lax"


def test_production_settings_harden_cookies_and_transport() -> None:
    assert prod.SESSION_COOKIE_SECURE and prod.CSRF_COOKIE_SECURE
    assert prod.SESSION_COOKIE_NAME.startswith("__Host-")
    assert prod.SECURE_SSL_REDIRECT and prod.SECURE_HSTS_SECONDS >= 31536000
    assert prod.DEMO_LOGIN is False and prod.DEBUG is False
    assert prod.CACHES["default"]["BACKEND"].endswith("RedisCache")


def test_production_health_checks_skip_the_https_redirect() -> None:
    assert prod.SECURE_SSL_REDIRECT is True
    assert any(re.match(pattern, "api/health") for pattern in prod.SECURE_REDIRECT_EXEMPT)
    assert not any(re.match(pattern, "api/auth/login") for pattern in prod.SECURE_REDIRECT_EXEMPT)
