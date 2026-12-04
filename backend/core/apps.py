from django.apps import AppConfig
from django.db.models.signals import post_migrate

from core.rls import enable_rls


class CoreConfig(AppConfig):
    name = "core"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self) -> None:
        post_migrate.connect(enable_rls, dispatch_uid="core.enable_rls")
