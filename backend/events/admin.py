from django.contrib import admin

from .models import Event


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("created_at", "type", "actor_id", "entity_id", "model_version")
    list_filter = ("type", "model_version")
    search_fields = ("actor_id", "entity_id")
    readonly_fields = ("id", "type", "actor_id", "entity_id", "model_version", "payload", "created_at")

    def has_add_permission(self, request: object) -> bool:
        return False

    def has_change_permission(self, request: object, obj: object = None) -> bool:
        return False
