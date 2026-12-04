"""Account emails: password reset and email verification. Sent after commit; a mail failure is logged, never raised."""

import logging

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core import signing
from django.core.mail import EmailMessage
from django.db import transaction
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from .models import User

logger = logging.getLogger(__name__)

VERIFY_SALT = "pow.accounts.verify-email"
VERIFY_MAX_AGE_SECONDS = 3 * 24 * 60 * 60


def _link(path: str, **params: str) -> str:
    query = "&".join(f"{k}={v}" for k, v in params.items())
    return f"{settings.APP_ORIGIN.rstrip('/')}{path}?{query}"


def _send_after_commit(to: str, subject: str, body: str) -> None:
    def send() -> None:
        try:
            EmailMessage(subject=subject, body=body, from_email=settings.DEFAULT_FROM_EMAIL, to=[to]).send()
        except Exception as exc:
            logger.warning("Email %r to user not sent (%s: %s)", subject, type(exc).__name__, exc)

    transaction.on_commit(send)


def reset_uid(user: User) -> str:
    return urlsafe_base64_encode(force_bytes(user.pk))


def user_for_uid(uid: str) -> User | None:
    try:
        pk = int(force_str(urlsafe_base64_decode(uid)))
    except (ValueError, TypeError, OverflowError):
        return None
    return User.objects.filter(pk=pk, is_active=True).first()


def send_password_reset(user: User) -> None:
    """One-hour link; the token stops working once the password changes or the user signs in."""
    link = _link("/reset-password", uid=reset_uid(user), token=default_token_generator.make_token(user))
    body = (
        f"Hello {user.name},\n\n"
        "Someone asked to reset the password of your POW account. If it was you, open this link within one hour:\n\n"
        f"{link}\n\n"
        "If it was not you, ignore this email; your password stays the same.\n"
    )
    _send_after_commit(user.email, "Reset your POW password", body)


def verification_token(user: User) -> str:
    return signing.dumps({"u": user.pk, "e": user.email.lower()}, salt=VERIFY_SALT)


def user_for_verification(token: str) -> User | None:
    """The user a verification token was issued to, if it is fresh and the email has not changed since."""
    try:
        data = signing.loads(token, salt=VERIFY_SALT, max_age=VERIFY_MAX_AGE_SECONDS)
    except signing.BadSignature:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("u"), int):
        return None
    user = User.objects.filter(pk=int(data["u"]), is_active=True).first()
    if user is None or user.email.lower() != data.get("e"):
        return None
    return user


def send_verification(user: User) -> None:
    link = _link("/verify-email", token=verification_token(user))
    body = (
        f"Hello {user.name},\n\n"
        "Confirm the email address of your POW account by opening this link within three days:\n\n"
        f"{link}\n\n"
        "If you did not create a POW account, ignore this email.\n"
    )
    _send_after_commit(user.email, "Confirm your email for POW", body)
