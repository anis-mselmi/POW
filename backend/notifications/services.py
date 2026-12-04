from collections.abc import Iterable

from accounts.models import User

from .models import Notification


def _user_id(user: User | int) -> int:
    return user if isinstance(user, int) else user.pk


def notify(
    users: Iterable[User | int | None],
    *,
    kind: str,
    title: str,
    body: str,
    link: str = "",
) -> list[Notification]:
    ids = sorted({_user_id(u) for u in users if u is not None})
    created = [
        Notification(user_id=user_id, kind=kind, title=title[:200], body=body[:500], link=link[:300]) for user_id in ids
    ]
    return Notification.objects.bulk_create(created)
