from django.contrib import admin

from .models import AuditLog, FraudFlag


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "action", "subject_type", "subject_id", "actor")
    list_filter = ("action", "subject_type")
    search_fields = ("action", "subject_id")
    readonly_fields = ("actor", "action", "subject_type", "subject_id", "details", "created_at")


@admin.register(FraudFlag)
class FraudFlagAdmin(admin.ModelAdmin):
    list_display = ("created_at", "rule", "risk", "status", "subject_type", "subject_id")
    list_filter = ("status", "risk", "rule", "subject_type")
    search_fields = ("rule", "subject_id", "reason")
    readonly_fields = ("rule", "subject_type", "subject_id", "subject_user", "reason", "evidence", "created_at")
