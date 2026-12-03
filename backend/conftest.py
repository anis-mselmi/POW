from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from django.test import Client
from pytest_django.fixtures import Settings as SettingsWrapper

from accounts.roles import Role, grant
from tests.factories import UserFactory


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
