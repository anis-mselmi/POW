import logging
from typing import Any
from unittest.mock import patch

import pytest
from celery import current_app
from kombu.exceptions import OperationalError

from core.tasks import enqueue


def test_enqueue_publishes_without_retry_after_commit() -> None:
    with (
        patch.object(current_app, "send_task") as send,
        patch("django.db.transaction.on_commit", side_effect=lambda f: f()),
    ):
        enqueue("ai.tasks.refresh_skill_levels", [7])
    send.assert_called_once_with("ai.tasks.refresh_skill_levels", args=[7], retry=False)


def test_broker_errors_are_logged_not_raised(caplog: pytest.LogCaptureFixture) -> None:
    def down(*args: Any, **kwargs: Any) -> None:
        raise OperationalError("Connection refused")

    with (
        patch.object(current_app, "send_task", side_effect=down),
        patch("django.db.transaction.on_commit", side_effect=lambda f: f()),
        caplog.at_level(logging.WARNING, logger="core.tasks"),
    ):
        enqueue("ai.tasks.prescore_submission", [3])
    assert "ai.tasks.prescore_submission not queued (OperationalError" in caplog.text
