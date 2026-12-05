"""Background work is best effort: a request never waits on, or fails because of, the task broker."""

import importlib
import logging
from collections.abc import Sequence

from celery import current_app
from django.db import transaction

logger = logging.getLogger(__name__)


def enqueue(task_name: str, args: Sequence[object]) -> None:
    """Queue a task after the transaction commits. Publishing does not retry; a broker error is logged and dropped.

    With CELERY_TASK_ALWAYS_EAGER (single-container demo, no broker) the task runs in-process after commit instead.
    """

    def publish() -> None:
        try:
            if current_app.conf.task_always_eager:
                if task_name not in current_app.tasks:
                    importlib.import_module(task_name.rsplit(".", 1)[0])
                current_app.tasks[task_name].apply(args=list(args))
            else:
                current_app.send_task(task_name, args=list(args), retry=False)
        except Exception as exc:
            logger.warning("Task %s not run (%s: %s); continuing without it.", task_name, type(exc).__name__, exc)

    transaction.on_commit(publish)
