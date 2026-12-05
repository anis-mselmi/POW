import logging
from typing import Any
from unittest.mock import patch

import pytest
from celery import current_app
from kombu.exceptions import OperationalError

from ai.tasks import refresh_skill_levels_task
from core.tasks import enqueue
from pow.settings import demo, prod


@pytest.fixture(autouse=True)
def broker_mode() -> Any:
    previous = current_app.conf.task_always_eager
    current_app.conf.task_always_eager = False
    yield
    current_app.conf.task_always_eager = previous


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
    assert "ai.tasks.prescore_submission not run (OperationalError" in caplog.text


def test_eager_mode_runs_the_task_in_process_instead_of_publishing() -> None:
    current_app.conf.task_always_eager = True
    task = refresh_skill_levels_task
    with (
        patch.object(current_app, "send_task") as send,
        patch.object(task, "apply") as apply,
        patch("django.db.transaction.on_commit", side_effect=lambda f: f()),
    ):
        enqueue("ai.tasks.refresh_skill_levels", [7])
    apply.assert_called_once_with(args=[7])
    send.assert_not_called()


def test_demo_profile_allows_demo_features_but_production_does_not() -> None:
    assert demo.DEBUG is False and demo.DEMO_LOGIN is True and demo.AI_ALLOW_SYNTHETIC_MODELS is True
    assert demo.SESSION_COOKIE_SECURE and demo.CSRF_COOKIE_SECURE and demo.CELERY_TASK_ALWAYS_EAGER
    assert prod.DEMO_LOGIN is False and prod.AI_ALLOW_SYNTHETIC_MODELS is False
