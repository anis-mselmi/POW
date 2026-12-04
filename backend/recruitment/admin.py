from django.contrib import admin

from .models import Invitation, Offer, PipelineEntry, StageChange


class StageChangeInline(admin.TabularInline):
    model = StageChange
    extra = 0
    can_delete = False
    readonly_fields = ("from_stage", "to_stage", "actor_name", "note", "at")


class InvitationInline(admin.TabularInline):
    model = Invitation
    extra = 0
    can_delete = False
    readonly_fields = ("recruiter_name", "scheduled_at", "format", "message", "status", "responded_at", "created_at")


@admin.register(PipelineEntry)
class PipelineEntryAdmin(admin.ModelAdmin):
    list_display = ("engineer", "company", "stage", "updated_at")
    list_filter = ("stage", "company")
    search_fields = ("engineer__email", "company__legal_name")
    readonly_fields = ("company", "engineer", "challenge", "created_at", "updated_at")
    inlines = [StageChangeInline, InvitationInline]


@admin.register(Offer)
class OfferAdmin(admin.ModelAdmin):
    list_display = ("entry", "created_by", "created_at")
    readonly_fields = ("entry", "created_by", "note", "created_at")
