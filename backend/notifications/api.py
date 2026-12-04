from datetime import datetime

from django.http import HttpRequest
from ninja import Router, Schema
from pydantic import Field

from accounts.permissions import current_user

from .models import Notification

router = Router(tags=["notifications"])


class NotificationOut(Schema):
    id: int
    kind: str
    title: str
    body: str
    link: str
    read: bool
    created_at: datetime


class MarkReadIn(Schema):
    ids: list[int] = Field(default_factory=list, max_length=500)
    all: bool = False


class MarkReadOut(Schema):
    updated: int


@router.get("", response=list[NotificationOut], summary="Current user's notifications, newest first")
def list_notifications(request: HttpRequest) -> list[NotificationOut]:
    user = current_user(request)
    return [
        NotificationOut(
            id=n.pk, kind=n.kind, title=n.title, body=n.body, link=n.link, read=n.read, created_at=n.created_at
        )
        for n in Notification.objects.filter(user=user)[:200]
    ]


@router.post("/read", response=MarkReadOut, summary="Mark notifications as read")
def mark_read(request: HttpRequest, payload: MarkReadIn) -> MarkReadOut:
    user = current_user(request)
    queryset = Notification.objects.filter(user=user, read=False)
    if not payload.all:
        queryset = queryset.filter(pk__in=payload.ids)
    return MarkReadOut(updated=queryset.update(read=True))
