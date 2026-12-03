from django.contrib import admin

from .models import Company, CompanyMembership, VerificationEvidence, VerificationRequest


class MembershipInline(admin.TabularInline):
    model = CompanyMembership
    extra = 0


class VerificationRequestInline(admin.TabularInline):
    model = VerificationRequest
    extra = 0
    can_delete = False
    readonly_fields = ("status", "submitted_by", "checks", "reviewed_by", "reviewed_at", "created_at")
    exclude = ("admin_note",)


@admin.register(Company)
class CompanyAdmin(admin.ModelAdmin):
    list_display = ("legal_name", "country", "website_domain", "status", "verified_at", "created_at")
    list_filter = ("status", "country")
    search_fields = ("legal_name", "website_domain", "registration_number", "owner__email")
    readonly_fields = (
        "owner",
        "normalized_name",
        "website_domain",
        "email_domain",
        "verified_at",
        "verified_by",
        "created_at",
        "updated_at",
    )
    inlines = [MembershipInline, VerificationRequestInline]


@admin.register(VerificationRequest)
class VerificationRequestAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "status", "submitted_by", "reviewed_by", "created_at")
    list_filter = ("status",)
    search_fields = ("company__legal_name",)
    readonly_fields = ("company", "status", "submitted_by", "checks", "created_at", "reviewed_by", "reviewed_at")


@admin.register(VerificationEvidence)
class VerificationEvidenceAdmin(admin.ModelAdmin):
    list_display = ("id", "company", "kind", "mime", "size_bytes", "created_at")
    list_filter = ("kind", "mime")
    readonly_fields = (
        "company",
        "request",
        "kind",
        "file_name",
        "mime",
        "size_bytes",
        "sha256",
        "storage_path",
        "uploaded_by",
        "created_at",
    )
