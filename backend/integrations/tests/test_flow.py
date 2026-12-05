import base64
from collections.abc import Iterator
from datetime import timedelta
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from django.db import connection
from django.test import Client
from django.utils import timezone
from pytest_django.fixtures import Settings as SettingsWrapper

from accounts.models import User
from accounts.roles import Role, grant
from integrations import providers
from integrations.models import ConnectedAccount, OAuthState, OAuthToken
from integrations.providers import HttpResult, TokenSet
from integrations.services import access_token_for, store_tokens
from moderation.models import AuditLog, FraudFlag
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db

KEY = "k1:" + base64.b64encode(b"K" * 32).decode()
TOKEN = "gho_plaintext_token_value"


class FakeHttp:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict[str, Any]]] = []
        self.github_user: dict[str, Any] = {
            "id": 4242,
            "login": "nadia",
            "name": "Nadia",
            "html_url": "https://github.com/nadia",
        }
        self.token_status = 200
        self.user_status = 200
        self.figma_refresh: dict[str, Any] = {"access_token": "figma-new", "expires_in": 3600}

    def __call__(self, method: str, url: str, **kwargs: Any) -> HttpResult:
        self.calls.append((method, url, kwargs))
        if url == "https://github.com/login/oauth/access_token":
            body = {"access_token": TOKEN, "scope": "read:user"} if self.token_status == 200 else {"error": "bad"}
            return HttpResult(self.token_status, body)
        if url == "https://api.github.com/user":
            return HttpResult(self.user_status, self.github_user)
        if url.endswith("/grant"):
            return HttpResult(204, None)
        if url == "https://api.figma.com/v1/oauth/refresh":
            return HttpResult(200, self.figma_refresh)
        raise AssertionError(f"unexpected {method} {url}")


@pytest.fixture(autouse=True)
def configured(settings: SettingsWrapper) -> None:
    settings.TOKEN_ENCRYPTION_KEYS = [KEY]
    settings.GITHUB_CLIENT_ID = "gh-client"
    settings.GITHUB_CLIENT_SECRET = "gh-secret"
    settings.FIGMA_CLIENT_ID = "fg-client"
    settings.FIGMA_CLIENT_SECRET = "fg-secret"
    settings.APP_ORIGIN = "https://pow.example"


@pytest.fixture
def fake_http(monkeypatch: pytest.MonkeyPatch) -> Iterator[FakeHttp]:
    fake = FakeHttp()
    monkeypatch.setattr(providers, "http", fake)
    yield fake


def engineer_client() -> tuple[User, Client]:
    user = UserFactory()
    grant(user, Role.ENGINEER)
    client = Client()
    client.force_login(user)
    return user, client


def connect(client: Client) -> dict[str, list[str]]:
    response = client.get("/api/integrations/github/connect")
    assert response.status_code == 302
    location = urlparse(response["Location"])
    assert location.netloc == "github.com"
    return parse_qs(location.query)


def test_connect_stores_only_a_state_hash_and_uses_pkce(fake_http: FakeHttp) -> None:
    _, client = engineer_client()
    query = connect(client)
    assert query["redirect_uri"] == ["https://pow.example/api/integrations/github/callback"]
    assert query["code_challenge_method"] == ["S256"]
    row = OAuthState.objects.get()
    assert row.state_hash != query["state"][0]
    assert len(row.state_hash) == 64
    assert row.code_verifier_enc and query["code_challenge"][0] not in row.code_verifier_enc


def test_callback_connects_and_stores_the_token_encrypted(fake_http: FakeHttp) -> None:
    user, client = engineer_client()
    state = connect(client)["state"][0]
    response = client.get(f"/api/integrations/github/callback?code=abc&state={state}")
    assert response["Location"] == "https://pow.example/integrations?connected=github"
    account = ConnectedAccount.objects.get(user=user)
    assert (account.provider_user_id, account.username, account.status) == ("4242", "nadia", "connected")
    stored = OAuthToken.objects.get(account=account)
    assert TOKEN not in stored.access_token_enc
    with connection.cursor() as cursor:
        cursor.execute("SELECT access_token_enc FROM integrations_oauthtoken")
        assert TOKEN not in cursor.fetchone()[0]
    exchange = next(c for c in fake_http.calls if c[1].endswith("access_token"))
    assert exchange[2]["data"]["code_verifier"]
    assert OAuthState.objects.count() == 0
    listing = client.get("/api/integrations").json()["integrations"]
    github = next(i for i in listing if i["provider"] == "github")
    assert github["status"] == "connected" and github["account"]["username"] == "nadia"
    assert TOKEN not in client.get("/api/integrations").content.decode()


def test_state_is_single_use_bound_to_user_and_expires(fake_http: FakeHttp) -> None:
    _, client = engineer_client()
    state = connect(client)["state"][0]
    _, other = engineer_client()
    stolen = other.get(f"/api/integrations/github/callback?code=abc&state={state}")
    assert "error=invalid_state" in stolen["Location"]
    state = connect(client)["state"][0]
    OAuthState.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    expired = client.get(f"/api/integrations/github/callback?code=abc&state={state}")
    assert "error=invalid_state" in expired["Location"]
    assert client.get("/api/integrations/github/callback?code=abc").status_code == 302
    assert ConnectedAccount.objects.count() == 0
    assert AuditLog.objects.filter(action="integration.invalid_state").count() == 2


def test_provider_rejection_and_denied_consent_do_not_connect(fake_http: FakeHttp) -> None:
    _, client = engineer_client()
    state = connect(client)["state"][0]
    denied = client.get(f"/api/integrations/github/callback?error=access_denied&state={state}")
    assert "error=access_denied" in denied["Location"]
    fake_http.token_status = 401
    state = connect(client)["state"][0]
    rejected = client.get(f"/api/integrations/github/callback?code=bad&state={state}")
    assert "error=authorization_failed" in rejected["Location"]
    assert ConnectedAccount.objects.count() == 0


def test_an_account_linked_to_another_user_is_refused_and_flagged(fake_http: FakeHttp) -> None:
    _, first = engineer_client()
    first.get(f"/api/integrations/github/callback?code=a&state={connect(first)['state'][0]}")
    second_user, second = engineer_client()
    response = second.get(f"/api/integrations/github/callback?code=b&state={connect(second)['state'][0]}")
    assert "error=account_already_linked" in response["Location"]
    flag = FraudFlag.objects.get(rule="duplicate-account-link")
    assert flag.subject_user == second_user


def test_disconnect_revokes_at_the_provider_and_deletes_tokens(fake_http: FakeHttp) -> None:
    _, client = engineer_client()
    client.get(f"/api/integrations/github/callback?code=a&state={connect(client)['state'][0]}")
    response = client.post("/api/integrations/github/disconnect")
    assert response.json() == {"ok": True}
    revoke = next(c for c in fake_http.calls if c[1].endswith("/grant"))
    assert revoke[0] == "DELETE" and revoke[2]["json"] == {"access_token": TOKEN}
    assert ConnectedAccount.objects.count() == 0 and OAuthToken.objects.count() == 0


def test_a_rotated_away_key_marks_the_account_expired(fake_http: FakeHttp, settings: SettingsWrapper) -> None:
    _, client = engineer_client()
    client.get(f"/api/integrations/github/callback?code=a&state={connect(client)['state'][0]}")
    settings.TOKEN_ENCRYPTION_KEYS = ["k2:" + base64.b64encode(b"Z" * 32).decode()]
    github = next(i for i in client.get("/api/integrations").json()["integrations"] if i["provider"] == "github")
    assert github["status"] == "expired"


def test_expired_figma_token_is_refreshed(fake_http: FakeHttp) -> None:
    user, _ = engineer_client()
    account = ConnectedAccount.objects.create(user=user, provider="figma", provider_user_id="f1", username="nad")
    store_tokens(account, TokenSet(access_token="figma-old", refresh_token="figma-refresh", expires_in=1))
    OAuthToken.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
    assert access_token_for(account) == "figma-new"
    assert any(c[1].endswith("/oauth/refresh") for c in fake_http.calls)


def test_unconfigured_provider_redirects_back_with_an_error(settings: SettingsWrapper) -> None:
    settings.LINKEDIN_CLIENT_ID = ""
    settings.DEMO_LOGIN = False
    _, client = engineer_client()
    response = client.get("/api/integrations/linkedin/connect")
    assert "error=provider_unconfigured" in response["Location"]
    linkedin = next(i for i in client.get("/api/integrations").json()["integrations"] if i["provider"] == "linkedin")
    assert linkedin["status"] == "unavailable" and linkedin["configured"] is False


def test_only_engineers_use_integrations() -> None:
    company = UserFactory()
    grant(company, Role.COMPANY)
    client = Client()
    client.force_login(company)
    assert client.get("/api/integrations").status_code == 403
    assert "error=sign_in_required" in Client().get("/api/integrations/github/connect")["Location"]


def test_new_tables_get_row_level_security() -> None:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity"
        )
        assert cursor.fetchall() == []


def test_demo_connection_is_labelled_tokenless_and_never_verifies(settings: SettingsWrapper) -> None:
    settings.DEMO_LOGIN = True
    settings.GITHUB_CLIENT_ID = ""
    user, client = engineer_client()
    github = next(i for i in client.get("/api/integrations").json()["integrations"] if i["provider"] == "github")
    assert (github["mode"], github["status"], github["configured"]) == ("demo", "disconnected", False)
    account = client.post("/api/integrations/github/demo-connect").json()
    assert account["demo"] is True and account["display_name"].endswith("(demo)")
    stored = ConnectedAccount.objects.get(user=user, provider="github")
    assert OAuthToken.objects.filter(account=stored).count() == 0
    assert access_token_for(stored) is None
    stored.refresh_from_db()
    assert stored.status == "connected"
    assert client.post("/api/integrations/github/sync").status_code == 200
    assert client.post("/api/integrations/github/disconnect").json() == {"ok": True}
    assert ConnectedAccount.objects.count() == 0


def test_demo_connection_is_refused_in_production_or_when_oauth_is_configured(settings: SettingsWrapper) -> None:
    _, client = engineer_client()
    settings.DEMO_LOGIN = True
    assert client.post("/api/integrations/github/demo-connect").status_code == 404
    settings.DEMO_LOGIN = False
    settings.LINKEDIN_CLIENT_ID = ""
    assert client.post("/api/integrations/linkedin/demo-connect").status_code == 404
