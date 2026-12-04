import sys

from django.apps import AppConfig

from . import runtime


class AiConfig(AppConfig):
    name = "ai"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self) -> None:
        if "pytest" in sys.modules or any(
            command in sys.argv for command in ("migrate", "makemigrations", "collectstatic")
        ):
            return
        runtime.current()
