from datetime import datetime
from typing import Any

from django.http import HttpRequest
from ninja import Router, Schema

from accounts.permissions import current_user, require_roles
from accounts.roles import Role
from core.errors import forbidden, not_found
from core.ratelimit import rate_limit
from submissions.models import Submission
from submissions.services import reviewer_context

from . import services
from .models import Certificate

me_router = Router(tags=["certificates"])
certificate_router = Router(tags=["certificates"])
reviewer_router = Router(tags=["certificates"])
verify_router = Router(tags=["verification"])


class CertificateOut(Schema):
    id: int
    public_id: str
    challenge_id: int
    challenge_title: str
    company_name: str
    summary: str
    technologies: list[str]
    reviewer_name: str
    overall_score: int
    status: str
    issued_at: datetime
    verification_code: str | None
    verification_path: str | None
    engineer_name: str
    synthetic: bool


class VerifyOut(Schema):
    valid: bool
    reason: str | None = None
    public_id: str | None = None
    challenge_title: str | None = None
    company_name: str | None = None
    engineer_name: str | None = None
    reviewer_name: str | None = None
    overall_score: int | None = None
    issued_at: str | None = None
    summary: str | None = None
    technologies: list[str] | None = None
    synthetic: bool | None = None


def _out(certificate: Certificate, *, with_code: bool) -> CertificateOut:
    code = certificate.verification_code if with_code else None
    return CertificateOut(
        id=certificate.pk,
        public_id=certificate.public_id,
        challenge_id=certificate.challenge_id,
        challenge_title=certificate.challenge_title,
        company_name=certificate.company.legal_name,
        summary=certificate.summary,
        technologies=list(certificate.technologies),
        reviewer_name=certificate.reviewer_name,
        overall_score=certificate.overall_score,
        status=certificate.status,
        issued_at=certificate.issued_at,
        verification_code=code,
        verification_path=f"/verify/{certificate.public_id}?code={code}" if code else None,
        engineer_name=certificate.engineer.name,
        synthetic=certificate.engineer.is_synthetic,
    )


@me_router.get("/certificates", response=list[CertificateOut], summary="Certificates earned by the current engineer")
def my_certificates(request: HttpRequest) -> list[CertificateOut]:
    user = require_roles(request, [Role.ENGINEER])
    certificates = Certificate.objects.select_related("company", "engineer").filter(engineer=user)
    return [_out(c, with_code=True) for c in certificates]


@certificate_router.get(
    "/{public_id}", response=CertificateOut, summary="Certificate detail for its owner or company members"
)
def get_certificate(request: HttpRequest, public_id: str) -> CertificateOut:
    user = current_user(request)
    certificate = Certificate.objects.select_related("company", "engineer").filter(public_id=public_id).first()
    if certificate is None:
        raise not_found("Certificate not found")
    if not services.can_view(user, certificate):
        raise forbidden("Only the engineer, the issuing company and administrators can open this certificate.")
    return _out(certificate, with_code=certificate.engineer_id == user.pk)


@reviewer_router.post(
    "/submissions/{submission_id}/certificate", response=CertificateOut, summary="Approve and issue a certificate"
)
def approve(request: HttpRequest, submission_id: int) -> CertificateOut:
    user = require_roles(request, [Role.REVIEWER])
    submission = Submission.objects.select_related("challenge__company", "engineer").filter(pk=submission_id).first()
    if submission is None:
        raise not_found("Submission not found")
    reviewer_context(user, submission)
    certificate = services.issue(user, submission)
    return _out(certificate, with_code=False)


@verify_router.get("/{public_id}", response=VerifyOut, summary="Public certificate verification")
@rate_limit("certificate-verify", limit=60, window=60)
def verify(request: HttpRequest, public_id: str, code: str = "") -> dict[str, Any]:
    return services.verify_public(public_id, code)
