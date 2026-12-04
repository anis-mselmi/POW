from django.contrib import admin

from .models import Notification


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("created_at", "user", "kind", "title", "read")
    list_filter = ("kind", "read")
    search_fields = ("user__email", "title")
    readonly_fields = ("user", "kind", "title", "body", "link", "created_at")
