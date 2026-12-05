from datetime import datetime
from typing import Any, Literal

from django.http import HttpRequest, HttpResponseRedirect
from ninja import Router, Schema

from accounts.models import User
from accounts.permissions import require_roles
from accounts.roles import Role, has_role
from core.errors import ApiError
from core.ratelimit import by_user, rate_limit

from . import services
from .models import ConnectedAccount
from .providers import PROVIDERS

router = Router(tags=["integrations"])

IntegrationStatus = Literal["connected", "expired", "revoked", "disconnected", "unavailable"]


class AccountOut(Schema):
    demo: bool
    username: str
    display_name: str
    profile_url: str
    scopes: str
    connected_at: datetime
    last_synced_at: datetime | None
    metadata: dict[str, Any]


class IntegrationOut(Schema):
    provider: str
    label: str
    configured: bool
    mode: Literal["oauth", "demo", "unavailable"]
    requested_scopes: str
    status: IntegrationStatus
    account: AccountOut | None


class IntegrationsOut(Schema):
    integrations: list[IntegrationOut]


class OkOut(Schema):
    ok: bool


def _account_out(account: ConnectedAccount | None) -> AccountOut | None:
    if account is None:
        return None
    return AccountOut(
        demo=services.is_demo(account),
        username=account.username,
        display_name=account.display_name,
        profile_url=account.profile_url,
        scopes=account.scopes,
        connected_at=account.connected_at,
        last_synced_at=account.last_synced_at,
        metadata=account.metadata,
    )


def _engineer(request: HttpRequest) -> User:
    return require_roles(request, [Role.ENGINEER])


@router.get("", response=IntegrationsOut, summary="Your account connections (tokens are never returned)")
def list_integrations(request: HttpRequest) -> IntegrationsOut:
    user = _engineer(request)
    accounts = {a.provider: a for a in ConnectedAccount.objects.filter(user=user)}
    items = []
    for provider in PROVIDERS.values():
        account = accounts.get(provider.id)
        if account is not None and account.status == ConnectedAccount.Status.CONNECTED:
            services.access_token_for(account)
            account.refresh_from_db()
        configured = services.is_available(provider)
        demo = services.demo_mode_for(provider)
        mode: Literal["oauth", "demo", "unavailable"] = "oauth" if configured else ("demo" if demo else "unavailable")
        status: IntegrationStatus
        if account is not None:
            status = account.status  # type: ignore[assignment]
        else:
            status = "disconnected" if configured or demo else "unavailable"
        items.append(
            IntegrationOut(
                provider=provider.id,
                label=provider.label,
                configured=configured,
                mode=mode,
                requested_scopes=provider.scopes(),
                status=status,
                account=_account_out(account),
            )
        )
    return IntegrationsOut(integrations=items)


@router.get("/{provider}/connect", summary="Start connecting an account (redirects to the provider)")
@rate_limit("integration-connect", limit=20, window=60, key=by_user)
def connect(request: HttpRequest, provider: str) -> HttpResponseRedirect:
    target = services.provider_or_404(provider)
    user = request.user
    if not isinstance(user, User) or not has_role(user, Role.ENGINEER):
        return HttpResponseRedirect(services.back_to_app(error="sign_in_required", provider=target.id))
    try:
        return HttpResponseRedirect(services.start_connect(user, target))
    except ApiError as exc:
        return HttpResponseRedirect(services.back_to_app(error=exc.code, provider=target.id))


@router.get("/{provider}/callback", summary="OAuth callback (redirects back to /integrations)")
def callback(
    request: HttpRequest, provider: str, code: str = "", state: str = "", error: str = ""
) -> HttpResponseRedirect:
    target = services.provider_or_404(provider)
    user = request.user
    if not user.is_authenticated:
        return HttpResponseRedirect(services.back_to_app(error="sign_in_required", provider=target.id))
    assert isinstance(user, User)
    result = services.finish_connect(user, target, code=code[:2000], state=state[:200], error=error[:200])
    return HttpResponseRedirect(result.url(target.id))


@router.post(
    "/{provider}/demo-connect", response=AccountOut, summary="Link a labelled demo account (demo environments only)"
)
@rate_limit("integration-demo-connect", limit=20, window=60, key=by_user)
def demo_connect(request: HttpRequest, provider: str) -> AccountOut:
    user = _engineer(request)
    out = _account_out(services.connect_demo(user, services.provider_or_404(provider)))
    assert out is not None
    return out


@router.post("/{provider}/sync", response=AccountOut, summary="Refresh the connected account's public details")
@rate_limit("integration-sync", limit=6, window=60, key=by_user)
def sync(request: HttpRequest, provider: str) -> AccountOut:
    user = _engineer(request)
    account = services.sync(user, services.provider_or_404(provider))
    out = _account_out(account)
    assert out is not None
    return out


@router.post("/{provider}/disconnect", response=OkOut, summary="Disconnect and revoke the provider authorization")
def disconnect(request: HttpRequest, provider: str) -> OkOut:
    user = _engineer(request)
    services.disconnect(user, services.provider_or_404(provider))
    return OkOut(ok=True)
