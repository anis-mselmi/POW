from django.conf import settings
from django.db import models


class Company(models.Model):
    class Status(models.TextChoices):
        UNVERIFIED = "UNVERIFIED"
        PENDING_REVIEW = "PENDING_REVIEW"
        VERIFIED = "VERIFIED"
        REJECTED = "REJECTED"
        MORE_INFORMATION_REQUIRED = "MORE_INFORMATION_REQUIRED"

    owner = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="company")
    legal_name = models.CharField(max_length=160)
    normalized_name = models.CharField(max_length=160)
    country = models.CharField(max_length=2)
    registration_number = models.CharField(max_length=60, blank=True, default="")
    website = models.URLField(max_length=200)
    website_domain = models.CharField(max_length=253)
    email_domain = models.CharField(max_length=253)
    address = models.CharField(max_length=300)
    representative_name = models.CharField(max_length=120)
    representative_role = models.CharField(max_length=80)
    industry = models.CharField(max_length=80, blank=True, default="")
    size_label = models.CharField(max_length=40, blank=True, default="")
    description = models.TextField(blank=True, default="", max_length=2000)
    founded_year = models.PositiveSmallIntegerField(null=True, blank=True)
    status = models.CharField(max_length=32, choices=Status.choices, default=Status.UNVERIFIED)
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=["normalized_name", "country"], name="company_name_country_idx"),
            models.Index(fields=["website_domain"], name="company_domain_idx"),
        ]

    def __str__(self) -> str:
        return self.legal_name


class CompanyMembership(models.Model):
    class Role(models.TextChoices):
        REVIEWER = "reviewer"
        RECRUITER = "recruiter"

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="company_memberships")
    role = models.CharField(max_length=20, choices=Role.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["company", "user"], name="membership_company_user_uq")]

    def __str__(self) -> str:
        return f"{self.user.email} as {self.role} at {self.company.legal_name}"


class VerificationRequest(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="verification_requests")
    status = models.CharField(max_length=32, choices=Company.Status.choices)
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    checks = models.JSONField(default=list)
    admin_note = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Verification #{self.pk} for {self.company.legal_name} [{self.status}]"


class VerificationEvidence(models.Model):
    class Kind(models.TextChoices):
        BUSINESS_REGISTRATION = "business-registration"
        TAX_CERTIFICATE = "tax-certificate"
        PROOF_OF_ADDRESS = "proof-of-address"
        REPRESENTATIVE_AUTHORIZATION = "representative-authorization"
        OTHER = "other"

    class Mime(models.TextChoices):
        PDF = "application/pdf"
        PNG = "image/png"
        JPEG = "image/jpeg"

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="evidence")
    request = models.ForeignKey(
        VerificationRequest, null=True, blank=True, on_delete=models.SET_NULL, related_name="evidence"
    )
    kind = models.CharField(max_length=40, choices=Kind.choices)
    file_name = models.CharField(max_length=200)
    mime = models.CharField(max_length=30, choices=Mime.choices)
    size_bytes = models.PositiveIntegerField()
    sha256 = models.CharField(max_length=64, db_index=True)
    storage_path = models.CharField(max_length=300, unique=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"{self.kind} ({self.file_name}) for {self.company.legal_name}"
