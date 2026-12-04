from collections.abc import Iterable

from django.http import HttpRequest

from core.errors import forbidden, unauthorized

from .models import User
from .roles import Role, has_role


def current_user(request: HttpRequest) -> User:
    user = request.user
    if not user.is_authenticated:
        raise unauthorized()
    assert isinstance(user, User)
    return user


def require_roles(request: HttpRequest, roles: Iterable[Role]) -> User:
    user = current_user(request)
    wanted = list(roles)
    if not any(has_role(user, role) for role in wanted):
        raise forbidden(f"This action requires one of: {', '.join(wanted)}")
    return user
