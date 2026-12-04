from datetime import datetime
from typing import Literal

from ninja import Schema
from pydantic import Field

from .models import Company, CompanyMembership, VerificationEvidence, VerificationRequest

EVIDENCE_KINDS = tuple(kind.value for kind in VerificationEvidence.Kind)
MemberRole = Literal["reviewer", "recruiter"]


class CompanyIn(Schema):
    legal_name: str = Field(min_length=2, max_length=160)
    country: str = Field(min_length=2, max_length=2, pattern=r"^[A-Za-z]{2}$")
    registration_number: str | None = Field(default=None, max_length=60)
    website: str = Field(min_length=4, max_length=200)
    email_domain: str = Field(max_length=120, pattern=r"^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
    address: str = Field(min_length=5, max_length=300)
    representative_name: str = Field(min_length=2, max_length=120)
    representative_role: str = Field(min_length=2, max_length=80)


class EvidenceOut(Schema):
    id: int
    kind: str
    file_name: str
    mime: str
    size_bytes: int
    sha256: str
    created_at: datetime
    request_id: int | None


class CheckOut(Schema):
    key: str
    label: str
    status: str
    detail: str


class RequestOut(Schema):
    id: int
    status: str
    checks: list[CheckOut]
    admin_note: str
    reviewed_at: datetime | None
    created_at: datetime


class CompanyOut(Schema):
    id: int
    legal_name: str
    normalized_name: str
    country: str
    registration_number: str
    website: str
    website_domain: str
    email_domain: str
    address: str
    representative_name: str
    representative_role: str
    status: str
    verified_at: datetime | None
    industry: str
    size_label: str
    description: str
    founded_year: int | None

    @staticmethod
    def from_company(company: Company) -> "CompanyOut":
        return CompanyOut(
            id=company.pk,
            legal_name=company.legal_name,
            normalized_name=company.normalized_name,
            country=company.country,
            registration_number=company.registration_number,
            website=company.website,
            website_domain=company.website_domain,
            email_domain=company.email_domain,
            address=company.address,
            representative_name=company.representative_name,
            representative_role=company.representative_role,
            status=company.status,
            verified_at=company.verified_at,
            industry=company.industry,
            size_label=company.size_label,
            description=company.description,
            founded_year=company.founded_year,
        )


class AboutIn(Schema):
    industry: str = Field(default="", max_length=80)
    size_label: str = Field(default="", max_length=40)
    description: str = Field(default="", max_length=2000)
    founded_year: int | None = Field(default=None, ge=1800, le=2100)


class VerificationStateOut(Schema):
    company: CompanyOut | None
    requests: list[RequestOut]
    evidence: list[EvidenceOut]


class SubmitOut(Schema):
    request_id: int
    checks: list[CheckOut]


class MemberIn(Schema):
    email: str = Field(max_length=254)
    role: MemberRole


class MemberOut(Schema):
    user_id: int
    email: str
    name: str
    role: str

    @staticmethod
    def from_membership(membership: CompanyMembership) -> "MemberOut":
        return MemberOut(
            user_id=membership.user_id, email=membership.user.email, name=membership.user.name, role=membership.role
        )


class LinkOut(Schema):
    url: str


class AdminQueueItem(Schema):
    company_id: int
    legal_name: str
    country: str
    website: str
    status: str
    owner_email: str
    request_id: int | None
    submitted_at: datetime | None


class AdminDecisionIn(Schema):
    decision: Literal["VERIFIED", "REJECTED", "MORE_INFORMATION_REQUIRED"]
    note: str = Field(default="", max_length=2000)
    acknowledge_failed_checks: bool = False


def request_out(request: VerificationRequest) -> RequestOut:
    return RequestOut(
        id=request.pk,
        status=request.status,
        checks=[CheckOut(**c) for c in request.checks],
        admin_note=request.admin_note,
        reviewed_at=request.reviewed_at,
        created_at=request.created_at,
    )


def evidence_out(evidence: VerificationEvidence) -> EvidenceOut:
    return EvidenceOut(
        id=evidence.pk,
        kind=evidence.kind,
        file_name=evidence.file_name,
        mime=evidence.mime,
        size_bytes=evidence.size_bytes,
        sha256=evidence.sha256,
        created_at=evidence.created_at,
        request_id=evidence.request_id,
    )
