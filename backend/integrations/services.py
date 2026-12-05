"""Connect, refresh, sync and disconnect OAuth accounts. Tokens are encrypted at rest and never returned to clients."""

import hashlib
import logging
import secrets
from dataclasses import dataclass
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from accounts.models import User
from core import crypto
from core.errors import ApiError, bad_request, not_found
from moderation.services import audit, raise_flag

from .models import ConnectedAccount, OAuthState, OAuthToken
from .providers import PROVIDERS, Identity, OAuthProvider, ProviderAuthError, ProviderError, TokenSet, pkce_pair

logger = logging.getLogger(__name__)

STATE_TTL = timedelta(minutes=10)
REFRESH_MARGIN = timedelta(seconds=60)


def provider_or_404(provider_id: str) -> OAuthProvider:
    provider = PROVIDERS.get(provider_id)
    if provider is None:
        raise not_found("Unknown provider")
    return provider


def is_available(provider: OAuthProvider) -> bool:
    return provider.client() is not None and crypto.is_configured()


def redirect_uri(provider: OAuthProvider) -> str:
    return f"{settings.APP_ORIGIN.rstrip('/')}/api/integrations/{provider.id}/callback"


def back_to_app(**params: str) -> str:
    return f"{settings.APP_ORIGIN.rstrip('/')}/integrations?{urlencode(params)}"


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _purpose(account: ConnectedAccount, kind: str) -> str:
    return f"oauth:{account.pk}:{kind}"


def store_tokens(account: ConnectedAccount, tokens: TokenSet) -> None:
    expires = timezone.now() + timedelta(seconds=int(tokens.expires_in)) if tokens.expires_in else None
    existing = OAuthToken.objects.filter(account=account).first()
    refresh = (
        crypto.encrypt(tokens.refresh_token, _purpose(account, "refresh"))
        if tokens.refresh_token
        else (existing.refresh_token_enc if existing else "")
    )
    OAuthToken.objects.update_or_create(
        account=account,
        defaults={
            "access_token_enc": crypto.encrypt(tokens.access_token, _purpose(account, "access")),
            "refresh_token_enc": refresh,
            "expires_at": expires,
        },
    )


def mark_status(account: ConnectedAccount, status: str, reason: str) -> None:
    account.status = status
    account.save(update_fields=["status"])
    audit(
        f"integration.{status}",
        actor=account.user,
        subject_type="connected_account",
        subject_id=account.pk,
        details={"provider": account.provider, "reason": reason},
    )


def _usable_access(account: ConnectedAccount, token: OAuthToken | None) -> str | None:
    if token is None:
        mark_status(account, ConnectedAccount.Status.REVOKED, "token missing")
        return None
    try:
        return crypto.decrypt(token.access_token_enc, _purpose(account, "access"))
    except crypto.CryptoError:
        mark_status(account, ConnectedAccount.Status.EXPIRED, "token could not be decrypted (key rotated or removed)")
        return None


def _refreshed(account: ConnectedAccount, token: OAuthToken) -> str | None:
    provider = PROVIDERS[account.provider]
    if not (token.refresh_token_enc and provider.refreshable):
        mark_status(account, ConnectedAccount.Status.EXPIRED, "access token expired")
        return None
    try:
        fresh = provider.refresh(crypto.decrypt(token.refresh_token_enc, _purpose(account, "refresh")))
    except ProviderAuthError:
        mark_status(account, ConnectedAccount.Status.REVOKED, "refresh rejected")
        return None
    except (ProviderError, crypto.CryptoError):
        mark_status(account, ConnectedAccount.Status.EXPIRED, "refresh failed")
        return None
    store_tokens(account, fresh)
    return fresh.access_token


def is_demo(account: ConnectedAccount) -> bool:
    return bool(account.metadata.get("demo"))


def demo_mode_for(provider: OAuthProvider) -> bool:
    """Demo connections stand in for OAuth only where demo login is on and the real provider is not configured."""
    return bool(settings.DEMO_LOGIN) and not is_available(provider)


def connect_demo(user: User, provider: OAuthProvider) -> ConnectedAccount:
    """Link a labelled demo account: no token, no call to the provider, and it never verifies authorship."""
    if not demo_mode_for(provider):
        raise not_found("Demo connections are not available here")
    handle = slugify(user.name) or f"engineer-{user.pk}"
    account, _ = ConnectedAccount.objects.update_or_create(
        user=user,
        provider=provider.id,
        defaults={
            "provider_user_id": f"demo-{user.pk}",
            "username": f"{handle}-demo",
            "display_name": f"{user.name} (demo)",
            "profile_url": "",
            "scopes": "",
            "status": ConnectedAccount.Status.CONNECTED,
            "metadata": {"demo": True},
            "connected_at": timezone.now(),
            "last_synced_at": timezone.now(),
        },
    )
    OAuthToken.objects.filter(account=account).delete()
    audit(
        "integration.demo_connected",
        actor=user,
        subject_type="connected_account",
        subject_id=account.pk,
        details={"provider": provider.id},
    )
    return account


def access_token_for(account: ConnectedAccount) -> str | None:
    """A usable access token, refreshed when possible; marks the account expired or revoked otherwise."""
    if account.status != ConnectedAccount.Status.CONNECTED or is_demo(account):
        return None
    token = OAuthToken.objects.filter(account=account).first()
    access = _usable_access(account, token)
    if (
        access is None
        or token is None
        or token.expires_at is None
        or token.expires_at > timezone.now() + REFRESH_MARGIN
    ):
        return access
    return _refreshed(account, token)


def connected_token(user: User, provider_id: str) -> tuple[ConnectedAccount, str] | None:
    """The user's connected account for a provider with a usable token, or None."""
    account = ConnectedAccount.objects.filter(user=user, provider=provider_id).first()
    if account is None:
        return None
    token = access_token_for(account)
    return (account, token) if token else None


def start_connect(user: User, provider: OAuthProvider) -> str:
    if not is_available(provider):
        raise ApiError(503, "provider_unconfigured", f"{provider.label} connections are not configured on this server")
    OAuthState.objects.filter(expires_at__lt=timezone.now()).delete()
    state = secrets.token_urlsafe(32)
    state_hash = _sha256(state)
    verifier, challenge = pkce_pair() if provider.pkce else (None, None)
    OAuthState.objects.create(
        state_hash=state_hash,
        user=user,
        provider=provider.id,
        code_verifier_enc=crypto.encrypt(verifier, f"oauth-state:{state_hash}") if verifier else "",
        expires_at=timezone.now() + STATE_TTL,
    )
    audit(
        "integration.connect_started",
        actor=user,
        subject_type="user",
        subject_id=user.pk,
        details={"provider": provider.id},
    )
    return provider.authorize_url(state=state, redirect_uri=redirect_uri(provider), code_challenge=challenge)


@dataclass(frozen=True)
class CallbackResult:
    connected: str | None = None
    error: str | None = None

    def url(self, provider_id: str) -> str:
        if self.connected:
            return back_to_app(connected=self.connected)
        return back_to_app(error=self.error or "provider_error", provider=provider_id)


def _consume_state(user: User, provider: OAuthProvider, state: str) -> OAuthState | None:
    with transaction.atomic():
        row = OAuthState.objects.select_for_update().filter(state_hash=_sha256(state)).first()
        if row is None:
            return None
        row.delete()
    if row.user_id != user.pk or row.provider != provider.id or row.expires_at < timezone.now():
        return None
    return row


def _checked_state(
    user: User, provider: OAuthProvider, *, code: str, state: str, error: str
) -> OAuthState | CallbackResult:
    if not state:
        return CallbackResult(error="missing_state")
    row = _consume_state(user, provider, state)
    if row is None:
        audit("integration.invalid_state", actor=user, details={"provider": provider.id})
        return CallbackResult(error="invalid_state")
    if error or not code:
        return CallbackResult(error=error[:64] if error else "access_denied")
    return row


def _exchange(provider: OAuthProvider, row: OAuthState, code: str) -> tuple[TokenSet, Identity] | CallbackResult:
    try:
        verifier = (
            crypto.decrypt(row.code_verifier_enc, f"oauth-state:{row.state_hash}") if row.code_verifier_enc else None
        )
        tokens = provider.exchange_code(code=code, redirect_uri=redirect_uri(provider), code_verifier=verifier)
        return tokens, provider.identity(tokens.access_token)
    except ProviderAuthError as exc:
        logger.warning("oauth callback rejected for %s: %s", provider.id, exc)
        return CallbackResult(error="authorization_failed")
    except (ProviderError, crypto.CryptoError) as exc:
        logger.warning("oauth callback failed for %s: %s", provider.id, exc)
        return CallbackResult(error="provider_error")


def finish_connect(user: User, provider: OAuthProvider, *, code: str, state: str, error: str) -> CallbackResult:
    row = _checked_state(user, provider, code=code, state=state, error=error)
    if isinstance(row, CallbackResult):
        return row
    exchanged = _exchange(provider, row, code)
    if isinstance(exchanged, CallbackResult):
        return exchanged
    tokens, identity = exchanged
    taken = (
        ConnectedAccount.objects.filter(provider=provider.id, provider_user_id=identity.provider_user_id)
        .exclude(user=user)
        .exists()
    )
    if taken:
        raise_flag(
            rule="duplicate-account-link",
            risk="high",
            reason=f"Tried to connect a {provider.label} account that is already linked to another POW user.",
            subject_type="user",
            subject_id=user.pk,
            subject_user=user,
            evidence={"provider": provider.id, "providerUserId": identity.provider_user_id},
        )
        return CallbackResult(error="account_already_linked")
    with transaction.atomic():
        account, _ = ConnectedAccount.objects.update_or_create(
            user=user,
            provider=provider.id,
            defaults={
                "provider_user_id": identity.provider_user_id,
                "username": identity.username,
                "display_name": identity.display_name,
                "profile_url": identity.profile_url,
                "scopes": tokens.scope or provider.scopes(),
                "status": ConnectedAccount.Status.CONNECTED,
                "metadata": identity.metadata,
                "connected_at": timezone.now(),
                "last_synced_at": timezone.now(),
            },
        )
        store_tokens(account, tokens)
    audit(
        "integration.connected",
        actor=user,
        subject_type="connected_account",
        subject_id=account.pk,
        details={"provider": provider.id, "username": identity.username},
    )
    return CallbackResult(connected=provider.id)


def sync(user: User, provider: OAuthProvider) -> ConnectedAccount:
    account = ConnectedAccount.objects.filter(user=user, provider=provider.id).first()
    if account is None:
        raise not_found(f"{provider.label} is not connected")
    if is_demo(account):
        account.last_synced_at = timezone.now()
        account.save(update_fields=["last_synced_at"])
        return account
    token = access_token_for(account)
    if token is None:
        raise bad_request("Authorization expired or revoked — reconnect the account", "authorization_expired")
    try:
        identity = provider.identity(token)
    except ProviderAuthError as exc:
        mark_status(account, ConnectedAccount.Status.REVOKED, "provider rejected token during sync")
        raise bad_request(
            "The provider rejected the stored authorization — reconnect the account", "authorization_revoked"
        ) from exc
    except ProviderError as exc:
        raise ApiError(502, "provider_error", f"{provider.label} is not responding. Try again later.") from exc
    account.username = identity.username
    account.display_name = identity.display_name
    account.profile_url = identity.profile_url
    account.metadata = identity.metadata
    account.last_synced_at = timezone.now()
    account.save(update_fields=["username", "display_name", "profile_url", "metadata", "last_synced_at"])
    audit(
        "integration.synced",
        actor=user,
        subject_type="connected_account",
        subject_id=account.pk,
        details={"provider": provider.id},
    )
    return account


def disconnect(user: User, provider: OAuthProvider) -> None:
    account = ConnectedAccount.objects.filter(user=user, provider=provider.id).first()
    if account is None:
        return
    token = access_token_for(account)
    if token and provider.client() is not None:
        try:
            provider.revoke(token)
        except (ProviderAuthError, ProviderError) as exc:
            logger.warning("revoking %s token failed, deleting locally: %s", provider.id, exc)
    account_id = account.pk
    account.delete()
    audit(
        "integration.disconnected",
        actor=user,
        subject_type="connected_account",
        subject_id=account_id,
        details={"provider": provider.id},
    )
