"""Background work is best effort: a request never waits on, or fails because of, the task broker."""

import logging
from collections.abc import Sequence

from celery import current_app
from django.db import transaction

logger = logging.getLogger(__name__)


def enqueue(task_name: str, args: Sequence[object]) -> None:
    """Queue a task after the transaction commits. Publishing does not retry; a broker error is logged and dropped."""

    def publish() -> None:
        try:
            current_app.send_task(task_name, args=list(args), retry=False)
        except Exception as exc:
            logger.warning("Task %s not queued (%s: %s); continuing without it.", task_name, type(exc).__name__, exc)

    transaction.on_commit(publish)
