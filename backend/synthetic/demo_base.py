"""Pieces shared by the demo seed modules."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta

from django.contrib.auth.hashers import make_password
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from accounts.models import User
from challenges.models import Challenge
from companies.models import Company


@dataclass
class DemoRefs:
    """Fixture ids mapped to the rows created for them."""

    users: dict[str, User] = field(default_factory=dict)
    engineers: dict[str, User] = field(default_factory=dict)
    companies: dict[str, Company] = field(default_factory=dict)
    challenges: dict[str, Challenge] = field(default_factory=dict)


def shift(value: str, offset: timedelta) -> datetime:
    parsed = parse_datetime(value)
    if parsed is None:
        raise ValueError(f"Bad fixture date: {value}")
    return parsed + offset


def demo_user(email: str, name: str) -> User:
    return User.objects.create(
        email=email.lower(),
        name=name,
        is_synthetic=True,
        is_demo=True,
        password=make_password(None),
        email_verified_at=timezone.now(),
    )
