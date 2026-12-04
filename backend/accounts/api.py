from typing import Literal

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import HttpRequest
from django.middleware.csrf import get_token
from django.utils import timezone
from ninja import Router, Schema
from pydantic import EmailStr, Field

from core.errors import bad_request, conflict, not_found, unauthorized
from core.ratelimit import by_email, by_user, rate_limit
from moderation.services import audit

from . import emails
from .models import User
from .roles import Role, ensure_groups, grant, role_names

router = Router(tags=["auth"])


class RegisterIn(Schema):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=10, max_length=200)
    role: Literal["engineer", "company"]


class LoginIn(Schema):
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=1, max_length=200)


class UserOut(Schema):
    id: int
    email: str
    name: str
    roles: list[str]
    email_verified: bool


class UserEnvelope(Schema):
    user: UserOut | None


class CsrfOut(Schema):
    csrf_token: str


def serialize(user: User) -> UserOut:
    return UserOut(
        id=user.pk,
        email=user.email,
        name=user.name,
        roles=role_names(user),
        email_verified=user.email_verified_at is not None,
    )


@router.get("/csrf", response=CsrfOut, summary="Issue a CSRF token and cookie")
def csrf(request: HttpRequest) -> CsrfOut:
    return CsrfOut(csrf_token=get_token(request))


@router.post("/register", response={200: UserEnvelope}, summary="Create an engineer or company account")
@rate_limit("register", limit=10, window=3600)
def register(request: HttpRequest, payload: RegisterIn) -> UserEnvelope:
    ensure_groups()
    email = str(payload.email).lower()
    if User.objects.filter(email__iexact=email).exists():
        raise conflict("An account with this email already exists", "email_taken")
    is_admin = email in settings.ADMIN_EMAILS
    role = Role.ADMIN if is_admin else Role(payload.role)
    user = User.objects.create_user(email=email, name=payload.name, password=payload.password, is_staff=is_admin)
    grant(user, role)
    login(request, user)
    audit("auth.register", actor=user, subject_type="user", subject_id=user.pk, details={"role": role.value})
    emails.send_verification(user)
    return UserEnvelope(user=serialize(user))


@router.post("/login", response={200: UserEnvelope}, summary="Start a session")
@rate_limit("login", limit=10, window=60)
@rate_limit("login-email", limit=20, window=3600, key=by_email)
def login_view(request: HttpRequest, payload: LoginIn) -> UserEnvelope:
    email = str(payload.email).lower()
    user = authenticate(request, username=email, password=payload.password)
    if user is None:
        audit("auth.login_failed", details={"email": email})
        raise unauthorized("Incorrect email or password", "bad_credentials")
    assert isinstance(user, User)
    login(request, user)
    audit("auth.login", actor=user, subject_type="user", subject_id=user.pk)
    return UserEnvelope(user=serialize(user))


class DemoAccountOut(Schema):
    email: str
    name: str
    roles: list[str]


class DemoLoginIn(Schema):
    email: EmailStr


def _require_demo_login() -> None:
    if not settings.DEMO_LOGIN:
        raise not_found("Demo login is disabled")


@router.get("/demo-accounts", response=list[DemoAccountOut], summary="Seeded demo accounts (DEMO_LOGIN only)")
def demo_accounts(request: HttpRequest) -> list[DemoAccountOut]:
    _require_demo_login()
    users = User.objects.filter(is_demo=True, is_active=True).prefetch_related("groups").order_by("pk")
    return [DemoAccountOut(email=u.email, name=u.name, roles=role_names(u)) for u in users]


@router.post("/demo-login", response={200: UserEnvelope}, summary="Sign in as a seeded demo account (DEMO_LOGIN only)")
@rate_limit("demo-login", limit=120, window=60)
def demo_login(request: HttpRequest, payload: DemoLoginIn) -> UserEnvelope:
    _require_demo_login()
    user = User.objects.filter(email=str(payload.email).lower(), is_demo=True, is_active=True).first()
    if user is None:
        raise not_found("No demo account with this email")
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    audit("auth.demo_login", actor=user, subject_type="user", subject_id=user.pk)
    return UserEnvelope(user=serialize(user))


class AccountIn(Schema):
    name: str = Field(min_length=2, max_length=120)


@router.put("/me", response=UserEnvelope, summary="Update your display name")
def update_me(request: HttpRequest, payload: AccountIn) -> UserEnvelope:
    user = request.user
    if not user.is_authenticated:
        raise unauthorized("Sign in first", "unauthenticated")
    assert isinstance(user, User)
    user.name = payload.name.strip()
    user.save(update_fields=["name"])
    audit("account.updated", actor=user, subject_type="user", subject_id=user.pk)
    return UserEnvelope(user=serialize(user))


@router.post("/logout", summary="End the session")
def logout_view(request: HttpRequest) -> dict[str, bool]:
    logout(request)
    return {"ok": True}


class OkOut(Schema):
    ok: bool


class PasswordResetIn(Schema):
    email: EmailStr = Field(max_length=254)


class PasswordResetConfirmIn(Schema):
    uid: str = Field(min_length=1, max_length=64)
    token: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=10, max_length=200)


class VerifyEmailIn(Schema):
    token: str = Field(min_length=1, max_length=512)


class VerifyEmailOut(Schema):
    ok: bool
    email: str


@router.post("/password-reset", response=OkOut, summary="Email a password reset link (same answer for any address)")
@rate_limit("password-reset", limit=5, window=3600)
@rate_limit("password-reset-email", limit=3, window=3600, key=by_email)
def password_reset(request: HttpRequest, payload: PasswordResetIn) -> OkOut:
    email = str(payload.email).lower()
    user = User.objects.filter(email__iexact=email, is_active=True, is_synthetic=False).first()
    if user is not None:
        emails.send_password_reset(user)
        audit("auth.password_reset_requested", actor=user, subject_type="user", subject_id=user.pk)
    return OkOut(ok=True)


@router.post("/password-reset/confirm", response=OkOut, summary="Set a new password with a reset link")
@rate_limit("password-reset-confirm", limit=10, window=3600)
def password_reset_confirm(request: HttpRequest, payload: PasswordResetConfirmIn) -> OkOut:
    user = emails.user_for_uid(payload.uid)
    if user is None or not default_token_generator.check_token(user, payload.token):
        raise bad_request("This reset link is invalid or has expired. Ask for a new one.", "invalid_token")
    try:
        validate_password(payload.password, user)
    except DjangoValidationError as exc:
        raise bad_request(" ".join(exc.messages), "weak_password") from exc
    user.set_password(payload.password)
    if user.email_verified_at is None:
        user.email_verified_at = timezone.now()
    user.save(update_fields=["password", "email_verified_at"])
    if request.user.is_authenticated and request.user.pk == user.pk:
        update_session_auth_hash(request, user)
    audit("auth.password_reset", actor=user, subject_type="user", subject_id=user.pk)
    return OkOut(ok=True)


@router.post("/verify-email", response=VerifyEmailOut, summary="Confirm an email address with a verification link")
@rate_limit("verify-email", limit=20, window=3600)
def verify_email(request: HttpRequest, payload: VerifyEmailIn) -> VerifyEmailOut:
    user = emails.user_for_verification(payload.token)
    if user is None:
        raise bad_request("This verification link is invalid or has expired. Ask for a new one.", "invalid_token")
    if user.email_verified_at is None:
        user.email_verified_at = timezone.now()
        user.save(update_fields=["email_verified_at"])
        audit("auth.email_verified", actor=user, subject_type="user", subject_id=user.pk)
    return VerifyEmailOut(ok=True, email=user.email)


@router.post("/verify-email/resend", response=OkOut, summary="Send a new verification email")
@rate_limit("verify-email-resend", limit=3, window=3600, key=by_user)
def resend_verification(request: HttpRequest) -> OkOut:
    user = request.user
    if not user.is_authenticated:
        raise unauthorized("Sign in first", "unauthenticated")
    assert isinstance(user, User)
    if user.email_verified_at is None:
        emails.send_verification(user)
    return OkOut(ok=True)


@router.get("/me", response=UserEnvelope, summary="Current user or null")
def me(request: HttpRequest) -> UserEnvelope:
    user = request.user
    if not user.is_authenticated:
        return UserEnvelope(user=None)
    assert isinstance(user, User)
    return UserEnvelope(user=serialize(user))
