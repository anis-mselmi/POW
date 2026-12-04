from django.http import HttpRequest
from ninja.utils import check_csrf

from core.errors import forbidden


def require_csrf(request: HttpRequest) -> bool:
    if check_csrf(request) is not None:
        raise forbidden("CSRF token missing or incorrect", "csrf")
    return True
