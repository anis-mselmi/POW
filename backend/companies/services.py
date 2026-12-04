from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import uuid4

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from accounts.roles import Role, grant, has_role
from core.errors import bad_request, conflict, forbidden, not_found
from core.security import safe_file_name, sha256_hex, sniff_mime
from moderation.services import audit, raise_flag

from .checks import (
    Check,
    CompanyFacts,
    DnsLookup,
    DuplicateCandidate,
    failed,
    normalize_name,
    resolver_lookup,
    run_company_checks,
    website_domain,
)
from .models import Company, CompanyMembership, VerificationEvidence, VerificationRequest
from .storage import private_storage

EDITABLE_STATUSES = frozenset(
    {Company.Status.UNVERIFIED, Company.Status.MORE_INFORMATION_REQUIRED, Company.Status.REJECTED}
)
MAX_DOCUMENTS = 8
MIN_NOTE_LENGTH = 10

CHECK_TO_RULE: dict[str, tuple[str, str]] = {
    "duplicates": ("duplicate-company-registration", "high"),
    "impersonation": ("company-impersonation-indicator", "high"),
    "email_reputation": ("suspicious-email-domain", "medium"),
    "domain_consistency": ("inconsistent-business-information", "low"),
}


@dataclass(frozen=True)
class ProfileData:
    legal_name: str
    country: str
    registration_number: str
    website: str
    email_domain: str
    address: str
    representative_name: str
    representative_role: str


def _ensure_editable(company: Company, message: str) -> None:
    if company.status not in EDITABLE_STATUSES:
        raise conflict(message, "locked")


def company_for(user: User) -> Company | None:
    return Company.objects.filter(owner=user).first()


def save_profile(owner: User, data: ProfileData) -> Company:
    domain = website_domain(data.website)
    if domain is None:
        raise bad_request("website: must be a public domain (no IP addresses or localhost)", "validation")
    existing = company_for(owner)
    if existing is not None and existing.status not in EDITABLE_STATUSES:
        raise conflict(f"Company details are locked while status is {existing.status}", "locked")
    fields: dict[str, Any] = {
        "legal_name": data.legal_name,
        "normalized_name": normalize_name(data.legal_name),
        "country": data.country.upper(),
        "registration_number": data.registration_number,
        "website": data.website,
        "website_domain": domain,
        "email_domain": data.email_domain.lower(),
        "address": data.address,
        "representative_name": data.representative_name,
        "representative_role": data.representative_role,
    }
    if existing is None:
        company = Company.objects.create(owner=owner, **fields)
        audit(
            "company.created",
            actor=owner,
            subject_type="company",
            subject_id=company.pk,
            details={"legalName": data.legal_name, "country": company.country},
        )
        return company
    for name, value in fields.items():
        setattr(existing, name, value)
    existing.save()
    audit(
        "company.updated",
        actor=owner,
        subject_type="company",
        subject_id=existing.pk,
        details={"legalName": data.legal_name, "country": existing.country},
    )
    return existing


def add_evidence(owner: User, company: Company, kind: str, upload: UploadedFile[Any]) -> VerificationEvidence:
    _ensure_editable(company, "Documents are locked while the request is under review")
    if VerificationEvidence.objects.filter(company=company).count() >= MAX_DOCUMENTS:
        raise bad_request(f"Maximum of {MAX_DOCUMENTS} documents per company")
    if upload.size > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise bad_request(f"File exceeds {settings.MAX_UPLOAD_MB} MB")
    data = upload.read()
    mime = sniff_mime(data)
    if mime is None:
        raise bad_request("Only PDF, PNG or JPEG documents are accepted (checked by file content)", "invalid_file_type")
    digest = sha256_hex(data)
    path = f"company-evidence/{company.pk}/{uuid4().hex}"
    private_storage().save(path, ContentFile(data))
    evidence = VerificationEvidence.objects.create(
        company=company,
        kind=kind,
        file_name=safe_file_name(upload.name or "document"),
        mime=mime,
        size_bytes=len(data),
        sha256=digest,
        storage_path=path,
        uploaded_by=owner,
    )
    if VerificationEvidence.objects.filter(sha256=digest).exclude(company=company).exists():
        raise_flag(
            rule="document-reused-by-another-company",
            risk="high",
            reason="An uploaded document is byte-identical to a document submitted by a different company.",
            subject_type="company",
            subject_id=company.pk,
            subject_user=owner,
            evidence={"sha256": digest},
        )
    audit(
        "company.evidence_uploaded",
        actor=owner,
        subject_type="company",
        subject_id=company.pk,
        details={"evidenceId": evidence.pk, "kind": kind, "mime": mime, "sha256": digest},
    )
    return evidence


def delete_evidence(owner: User, company: Company, evidence_id: int) -> None:
    _ensure_editable(company, "Documents are locked")
    evidence = VerificationEvidence.objects.filter(pk=evidence_id, company=company, request__isnull=True).first()
    if evidence is None:
        raise not_found("Document not found or already attached to a submitted request")
    private_storage().delete(evidence.storage_path)
    evidence.delete()
    audit(
        "company.evidence_deleted",
        actor=owner,
        subject_type="company",
        subject_id=company.pk,
        details={"evidenceId": evidence_id},
    )


def _facts(company: Company) -> CompanyFacts:
    return CompanyFacts(
        id=company.pk,
        legal_name=company.legal_name,
        normalized_name=company.normalized_name,
        country=company.country,
        registration_number=company.registration_number,
        website=company.website,
        website_domain=company.website_domain,
        email_domain=company.email_domain,
    )


def _candidate(company: Company) -> DuplicateCandidate:
    return DuplicateCandidate(
        legal_name=company.legal_name,
        normalized_name=company.normalized_name,
        website_domain=company.website_domain,
        registration_number=company.registration_number,
        country=company.country,
        id=company.pk,
    )


def submit_for_review(
    owner: User, company: Company, dns_lookup: DnsLookup | None = None
) -> tuple[VerificationRequest, list[Check]]:
    _ensure_editable(company, f"Cannot submit while status is {company.status}")
    if owner.email_verified_at is None:
        raise bad_request("Confirm your email address before submitting for verification", "email_unverified")
    evidence_qs = VerificationEvidence.objects.filter(company=company, request__isnull=True)
    evidence_count = evidence_qs.count()
    if evidence_count == 0:
        raise bad_request("Upload at least one supporting document", "documents_required")
    others = [_candidate(c) for c in Company.objects.exclude(pk=company.pk)]
    verified = [_candidate(c) for c in Company.objects.filter(status=Company.Status.VERIFIED).exclude(pk=company.pk)]
    lookup = dns_lookup or resolver_lookup
    checks = run_company_checks(
        _facts(company),
        owner.email,
        evidence_count,
        other_companies=others,
        verified_companies=verified,
        dns_lookup=lookup,
    )
    with transaction.atomic():
        request = VerificationRequest.objects.create(
            company=company,
            status=Company.Status.PENDING_REVIEW,
            submitted_by=owner,
            checks=[c.as_dict() for c in checks],
        )
        evidence_qs.update(request=request)
        company.status = Company.Status.PENDING_REVIEW
        company.save(update_fields=["status", "updated_at"])
        for check in failed(checks):
            if check.key in CHECK_TO_RULE:
                rule, risk = CHECK_TO_RULE[check.key]
                raise_flag(
                    rule=rule,
                    risk=risk,
                    reason=f"{check.label}: {check.detail}",
                    subject_type="company",
                    subject_id=company.pk,
                    subject_user=owner,
                    evidence={"check": check.key, "requestId": request.pk},
                )
        audit(
            "company.verification_submitted",
            actor=owner,
            subject_type="company",
            subject_id=company.pk,
            details={"requestId": request.pk, "failedChecks": [c.key for c in failed(checks)]},
        )
    return request, checks


def decide(admin: User, request_id: int, decision: str, note: str, acknowledge_failed_checks: bool) -> None:
    request = VerificationRequest.objects.select_related("company__owner").filter(pk=request_id).first()
    if request is None:
        raise not_found()
    company = request.company
    if company.owner_id == admin.pk:
        raise forbidden("Administrators cannot review their own company")
    if request.status != Company.Status.PENDING_REVIEW:
        raise conflict(f"Request already decided ({request.status})", "already_decided")
    if decision != Company.Status.VERIFIED and len(note) < MIN_NOTE_LENGTH:
        raise bad_request("Explain the decision to the company (10+ characters)")
    if decision == Company.Status.VERIFIED:
        if not request.evidence.exists():
            raise bad_request("Cannot verify without supporting documents", "documents_required")
        failing = [c for c in request.checks if c.get("status") == "fail"]
        if failing and (not acknowledge_failed_checks or len(note) < MIN_NOTE_LENGTH):
            labels = ", ".join(c["label"] for c in failing)
            raise bad_request(
                f"Failed checks must be acknowledged with a written justification: {labels}", "failed_checks"
            )
    with transaction.atomic():
        request.status = decision
        request.admin_note = note
        request.reviewed_by = admin
        request.reviewed_at = timezone.now()
        request.save(update_fields=["status", "admin_note", "reviewed_by", "reviewed_at"])
        company.status = decision
        if decision == Company.Status.VERIFIED:
            company.verified_at = timezone.now()
            company.verified_by = admin
        else:
            company.verified_at = None
            company.verified_by = None
        company.save(update_fields=["status", "verified_at", "verified_by", "updated_at"])
        audit(
            f"company.verification_{decision.lower()}",
            actor=admin,
            subject_type="company",
            subject_id=company.pk,
            details={"requestId": request.pk, "note": note, "acknowledgedFailedChecks": acknowledge_failed_checks},
        )


def add_member(owner: User, company: Company, email: str, role: str) -> CompanyMembership:
    target = User.objects.filter(email__iexact=email).first()
    if target is None:
        raise not_found("No account with this email. The person must register first.")
    if target.pk == owner.pk:
        raise conflict("The company owner cannot be added as a member", "validation")
    if has_role(target, Role.COMPANY) or has_role(target, Role.ADMIN) or has_role(target, Role.ENGINEER):
        raise conflict("Only accounts with no other role can join a company as reviewer or recruiter", "role_conflict")
    if CompanyMembership.objects.filter(user=target).exclude(company=company).exists():
        raise conflict("This account already belongs to another company", "role_conflict")
    membership, created = CompanyMembership.objects.get_or_create(company=company, user=target, defaults={"role": role})
    if not created:
        raise conflict("This person is already a member of your company", "already_member")
    grant(target, Role(role))
    audit(
        "company.member_added",
        actor=owner,
        subject_type="company",
        subject_id=company.pk,
        details={"userId": target.pk, "role": role},
    )
    return membership


def remove_member(owner: User, company: Company, user_id: int) -> None:
    membership = CompanyMembership.objects.filter(company=company, user_id=user_id).first()
    if membership is None:
        raise not_found("Member not found")
    membership.delete()
    target = membership.user
    if not CompanyMembership.objects.filter(user=target).exists():
        target.groups.remove(*target.groups.filter(name=membership.role))
    audit(
        "company.member_removed",
        actor=owner,
        subject_type="company",
        subject_id=company.pk,
        details={"userId": user_id},
    )
