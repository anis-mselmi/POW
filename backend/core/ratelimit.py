"""Fixed-window rate limits on the shared cache (Redis in production). Over the limit: 429 with Retry-After."""

import functools
import hashlib
import time
from collections.abc import Callable
from typing import Any, ParamSpec, TypeVar

from django.conf import settings
from django.core.cache import caches
from django.http import HttpRequest

from core.errors import ApiError

P = ParamSpec("P")
R = TypeVar("R")
KeyFn = Callable[..., str | None]


class RateLimited(ApiError):
    def __init__(self, retry_after: int) -> None:
        super().__init__(429, "rate_limited", "Too many requests. Try again later.")
        self.retry_after = retry_after


def client_ip(request: HttpRequest) -> str:
    """REMOTE_ADDR, or the address TRUSTED_PROXY_COUNT hops from the right of X-Forwarded-For behind proxies."""
    hops = int(settings.TRUSTED_PROXY_COUNT)
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if hops > 0 and forwarded:
        chain = [part.strip() for part in forwarded.split(",") if part.strip()]
        if len(chain) >= hops:
            return str(chain[-hops])
    return str(request.META.get("REMOTE_ADDR", "unknown"))


def by_ip(request: HttpRequest, *args: Any, **kwargs: Any) -> str:
    return f"ip:{client_ip(request)}"


def by_user(request: HttpRequest, *args: Any, **kwargs: Any) -> str:
    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated:
        return f"user:{user.pk}"
    return f"ip:{client_ip(request)}"


def by_email(request: HttpRequest, *args: Any, **kwargs: Any) -> str | None:
    payload = kwargs.get("payload")
    email = getattr(payload, "email", None)
    if not email:
        return None
    return "email:" + hashlib.sha256(str(email).lower().encode()).hexdigest()[:32]


def now() -> float:
    return time.time()


def hit(scope: str, key: str, limit: int, window: int) -> None:
    """Count one request for (scope, key); raise RateLimited when the window's count passes the limit."""
    if not settings.RATE_LIMIT_ENABLED:
        return
    cache = caches[settings.RATE_LIMIT_CACHE]
    current = int(now())
    bucket = current // window
    name = f"rl:{scope}:{key}:{bucket}"
    if cache.add(name, 1, timeout=window + 1):
        count = 1
    else:
        try:
            count = int(cache.incr(name))
        except ValueError:
            cache.add(name, 1, timeout=window + 1)
            count = 1
    if count > limit:
        raise RateLimited(retry_after=(bucket + 1) * window - current)


def rate_limit(scope: str, limit: int, window: int, key: KeyFn = by_ip) -> Callable[[Callable[P, R]], Callable[P, R]]:
    """Limit a django-ninja operation to `limit` calls per `window` seconds per key (IP by default)."""

    def decorate(view: Callable[P, R]) -> Callable[P, R]:
        @functools.wraps(view)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            request = args[0]
            assert isinstance(request, HttpRequest)
            value = key(request, *args[1:], **kwargs)
            if value is not None:
                hit(scope, value, limit, window)
            return view(*args, **kwargs)

        return wrapper

    return decorate
