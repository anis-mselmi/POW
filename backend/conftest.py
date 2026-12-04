from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from django.conf import settings as django_settings
from django.core.cache import caches
from django.test import Client
from pytest_django.fixtures import Settings as SettingsWrapper

from accounts.roles import Role, grant
from tests.factories import UserFactory


def pytest_configure(config: pytest.Config) -> None:
    """Tests create and drop databases. Refuse to run against a hosted Supabase database."""
    host = str(django_settings.DATABASES["default"].get("HOST", ""))
    if "supabase" in host:
        pytest.exit(
            f"Refusing to run tests against a hosted database ({host}). Use a local DATABASE_URL.", returncode=2
        )


@pytest.fixture(autouse=True)
def fixed_rate_limit_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """Rate-limit windows are fixed; a test must not straddle a window boundary."""
    monkeypatch.setattr("core.ratelimit.now", lambda: 1_800_000_030.0)


@pytest.fixture(autouse=True)
def fresh_cache() -> Iterator[None]:
    caches["default"].clear()
    yield
    caches["default"].clear()


@pytest.fixture(autouse=True)
def private_media(settings: SettingsWrapper, tmp_path: Path) -> Iterator[Path]:
    target = tmp_path / "private_media"
    target.mkdir()
    settings.PRIVATE_MEDIA_ROOT = target
    yield target


@pytest.fixture
def client() -> Client:
    return Client()


@pytest.fixture
def make_user() -> Callable[..., Any]:
    def build(role: Role | None = None, **kwargs: Any) -> Any:
        user = UserFactory(**kwargs)
        if role is not None:
            grant(user, role)
        return user

    return build


@pytest.fixture
def login(client: Client) -> Callable[[Any], Client]:
    def do_login(user: Any) -> Client:
        client.force_login(user)
        return client

    return do_login
