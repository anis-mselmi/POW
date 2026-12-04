"""OAuth providers (GitHub, Figma, LinkedIn OpenID Connect): authorize URL, code exchange, identity, refresh, revoke."""

import base64
import hashlib
import secrets
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlencode

import httpx
from django.conf import settings

TIMEOUT_SECONDS = 10
USER_AGENT = "POW-Integrations"
HTTP_UNAUTHORIZED = 401
HTTP_FORBIDDEN = 403
HTTP_ERROR_MIN = 400


class ProviderAuthError(Exception):
    """The provider rejected the code or token (401/403, or no token returned)."""


class ProviderError(Exception):
    """The provider failed for another reason (network, 5xx, unexpected body)."""


@dataclass(frozen=True)
class HttpResult:
    status: int
    data: Any


Http = Callable[..., HttpResult]


def default_http(
    method: str,
    url: str,
    *,
    headers: Mapping[str, str] | None = None,
    data: Mapping[str, str] | None = None,
    json: Any = None,
    auth: tuple[str, str] | None = None,
) -> HttpResult:
    try:
        response = httpx.request(
            method,
            url,
            headers=dict(headers or {}),
            data=dict(data) if data else None,
            json=json,
            auth=auth,
            timeout=TIMEOUT_SECONDS,
            follow_redirects=False,
        )
    except httpx.HTTPError as exc:
        raise ProviderError(type(exc).__name__) from exc
    body: Any = None
    if response.content:
        try:
            body = response.json()
        except ValueError:
            body = None
    return HttpResult(status=response.status_code, data=body)


http: Http = default_http


@dataclass(frozen=True)
class TokenSet:
    access_token: str
    refresh_token: str | None = None
    expires_in: int | None = None
    scope: str | None = None


@dataclass(frozen=True)
class Identity:
    provider_user_id: str
    username: str = ""
    display_name: str = ""
    profile_url: str = ""
    metadata: dict[str, Any] = field(default_factory=dict)


def pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def _check_auth(result: HttpResult, what: str) -> dict[str, Any]:
    if result.status in (HTTP_UNAUTHORIZED, HTTP_FORBIDDEN):
        raise ProviderAuthError(f"{what}: authorization rejected ({result.status})")
    if result.status >= HTTP_ERROR_MIN or not isinstance(result.data, dict):
        raise ProviderError(f"{what} failed ({result.status})")
    return result.data


def _github_headers(token: str | None = None) -> dict[str, str]:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": USER_AGENT, "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


class OAuthProvider:
    id: str = ""
    label: str = ""
    pkce: bool = False
    refreshable: bool = False

    def client(self) -> tuple[str, str] | None:
        prefix = self.id.upper()
        client_id = str(getattr(settings, f"{prefix}_CLIENT_ID", ""))
        secret = str(getattr(settings, f"{prefix}_CLIENT_SECRET", ""))
        return (client_id, secret) if client_id and secret else None

    def scopes(self) -> str:
        return str(getattr(settings, f"{self.id.upper()}_OAUTH_SCOPES", ""))

    def _client(self) -> tuple[str, str]:
        credentials = self.client()
        if credentials is None:
            raise ProviderError(f"{self.label} OAuth is not configured")
        return credentials

    def authorize_url(self, *, state: str, redirect_uri: str, code_challenge: str | None) -> str:
        raise NotImplementedError

    def exchange_code(self, *, code: str, redirect_uri: str, code_verifier: str | None) -> TokenSet:
        raise NotImplementedError

    def identity(self, token: str) -> Identity:
        raise NotImplementedError

    def refresh(self, refresh_token: str) -> TokenSet:
        raise ProviderAuthError(f"{self.label} tokens cannot be refreshed")

    def revoke(self, token: str) -> None:
        return None


class GitHub(OAuthProvider):
    id = "github"
    label = "GitHub"
    pkce = True

    def authorize_url(self, *, state: str, redirect_uri: str, code_challenge: str | None) -> str:
        client_id, _ = self._client()
        query = {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "scope": self.scopes(),
            "state": state,
            "allow_signup": "false",
        }
        if code_challenge:
            query |= {"code_challenge": code_challenge, "code_challenge_method": "S256"}
        return f"https://github.com/login/oauth/authorize?{urlencode(query)}"

    def exchange_code(self, *, code: str, redirect_uri: str, code_verifier: str | None) -> TokenSet:
        client_id, secret = self._client()
        form = {"client_id": client_id, "client_secret": secret, "code": code, "redirect_uri": redirect_uri}
        if code_verifier:
            form["code_verifier"] = code_verifier
        result = http(
            "POST",
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json", "User-Agent": USER_AGENT},
            data=form,
        )
        body = result.data if isinstance(result.data, dict) else {}
        token = body.get("access_token")
        if not token:
            raise ProviderAuthError(str(body.get("error_description") or "GitHub did not return an access token"))
        return TokenSet(access_token=str(token), scope=body.get("scope"))

    def identity(self, token: str) -> Identity:
        user = _check_auth(http("GET", "https://api.github.com/user", headers=_github_headers(token)), "GitHub /user")
        return Identity(
            provider_user_id=str(user["id"]),
            username=str(user.get("login") or ""),
            display_name=str(user.get("name") or ""),
            profile_url=str(user.get("html_url") or ""),
            metadata={
                "publicRepos": user.get("public_repos"),
                "followers": user.get("followers"),
                "accountCreatedAt": user.get("created_at"),
            },
        )

    def revoke(self, token: str) -> None:
        client_id, secret = self._client()
        http(
            "DELETE",
            f"https://api.github.com/applications/{client_id}/grant",
            headers=_github_headers(),
            json={"access_token": token},
            auth=(client_id, secret),
        )


class Figma(OAuthProvider):
    id = "figma"
    label = "Figma"
    refreshable = True

    def authorize_url(self, *, state: str, redirect_uri: str, code_challenge: str | None) -> str:
        client_id, _ = self._client()
        query = {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "scope": self.scopes(),
            "state": state,
            "response_type": "code",
        }
        return f"https://www.figma.com/oauth?{urlencode(query)}"

    def exchange_code(self, *, code: str, redirect_uri: str, code_verifier: str | None) -> TokenSet:
        result = http(
            "POST",
            "https://api.figma.com/v1/oauth/token",
            data={"redirect_uri": redirect_uri, "code": code, "grant_type": "authorization_code"},
            auth=self._client(),
        )
        body = result.data if isinstance(result.data, dict) else {}
        token = body.get("access_token")
        if not token:
            raise ProviderAuthError(str(body.get("message") or "Figma did not return an access token"))
        return TokenSet(
            access_token=str(token),
            refresh_token=body.get("refresh_token"),
            expires_in=body.get("expires_in"),
            scope=self.scopes(),
        )

    def identity(self, token: str) -> Identity:
        me = _check_auth(
            http("GET", "https://api.figma.com/v1/me", headers={"Authorization": f"Bearer {token}"}), "Figma /v1/me"
        )
        handle = str(me.get("handle") or "")
        return Identity(provider_user_id=str(me["id"]), username=handle, display_name=handle)

    def refresh(self, refresh_token: str) -> TokenSet:
        result = http(
            "POST",
            "https://api.figma.com/v1/oauth/refresh",
            data={"refresh_token": refresh_token},
            auth=self._client(),
        )
        body = result.data if isinstance(result.data, dict) else {}
        token = body.get("access_token")
        if not token:
            raise ProviderAuthError("Figma refresh failed")
        return TokenSet(access_token=str(token), refresh_token=refresh_token, expires_in=body.get("expires_in"))


class LinkedIn(OAuthProvider):
    id = "linkedin"
    label = "LinkedIn"

    def authorize_url(self, *, state: str, redirect_uri: str, code_challenge: str | None) -> str:
        client_id, _ = self._client()
        query = {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "state": state,
            "scope": self.scopes(),
        }
        return f"https://www.linkedin.com/oauth/v2/authorization?{urlencode(query)}"

    def exchange_code(self, *, code: str, redirect_uri: str, code_verifier: str | None) -> TokenSet:
        client_id, secret = self._client()
        result = http(
            "POST",
            "https://www.linkedin.com/oauth/v2/accessToken",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": client_id,
                "client_secret": secret,
                "redirect_uri": redirect_uri,
            },
        )
        body = result.data if isinstance(result.data, dict) else {}
        token = body.get("access_token")
        if not token:
            raise ProviderAuthError(str(body.get("error_description") or "LinkedIn did not return an access token"))
        return TokenSet(access_token=str(token), expires_in=body.get("expires_in"), scope=body.get("scope"))

    def identity(self, token: str) -> Identity:
        info = _check_auth(
            http("GET", "https://api.linkedin.com/v2/userinfo", headers={"Authorization": f"Bearer {token}"}),
            "LinkedIn /v2/userinfo",
        )
        return Identity(
            provider_user_id=str(info["sub"]),
            display_name=str(info.get("name") or ""),
            metadata={"emailVerifiedByLinkedIn": bool(info.get("email_verified")), "hasEmail": bool(info.get("email"))},
        )

    def revoke(self, token: str) -> None:
        client_id, secret = self._client()
        http(
            "POST",
            "https://www.linkedin.com/oauth/v2/revoke",
            data={"token": token, "client_id": client_id, "client_secret": secret},
        )


PROVIDERS: dict[str, OAuthProvider] = {p.id: p for p in (GitHub(), Figma(), LinkedIn())}
