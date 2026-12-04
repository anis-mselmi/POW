from django.http import HttpRequest, HttpResponse
from ninja import File, Form, Router
from ninja.files import UploadedFile

from accounts.models import User
from accounts.permissions import current_user, require_roles
from accounts.roles import Role, has_role
from core.errors import bad_request, forbidden, not_found
from core.ratelimit import by_user, rate_limit
from moderation.services import audit

from . import services
from .models import Company, CompanyMembership, VerificationEvidence
from .permissions import owned_company
from .schemas import (
    EVIDENCE_KINDS,
    AboutIn,
    CheckOut,
    CompanyIn,
    CompanyOut,
    LinkOut,
    MemberIn,
    MemberOut,
    SubmitOut,
    VerificationStateOut,
    evidence_out,
    request_out,
)
from .services import ProfileData
from .storage import make_download_token, private_storage, read_download_token

router = Router(tags=["company"])
download_router = Router(tags=["evidence"])


def _owner_company(request: HttpRequest) -> tuple[User, Company]:
    user = require_roles(request, [Role.COMPANY])
    company = owned_company(user)
    if company is None:
        raise bad_request("Save company details first")
    return user, company


def _state(company: Company | None) -> VerificationStateOut:
    if company is None:
        return VerificationStateOut(company=None, requests=[], evidence=[])
    return VerificationStateOut(
        company=CompanyOut.from_company(company),
        requests=[request_out(r) for r in company.verification_requests.all()],
        evidence=[evidence_out(e) for e in company.evidence.all()],
    )


@router.get("/verification", response=VerificationStateOut, summary="Company verification state")
def verification_state(request: HttpRequest) -> VerificationStateOut:
    user = require_roles(request, [Role.COMPANY])
    return _state(owned_company(user))


@router.put("/profile", response=CompanyOut, summary="Create or update company details")
def upsert_profile(request: HttpRequest, payload: CompanyIn) -> CompanyOut:
    user = require_roles(request, [Role.COMPANY])
    company = services.save_profile(
        user,
        ProfileData(
            legal_name=payload.legal_name,
            country=payload.country,
            registration_number=payload.registration_number or "",
            website=payload.website,
            email_domain=payload.email_domain,
            address=payload.address,
            representative_name=payload.representative_name,
            representative_role=payload.representative_role,
        ),
    )
    return CompanyOut.from_company(company)


@router.put("/about", response=CompanyOut, summary="Public description of the company (editable at any status)")
def update_about(request: HttpRequest, payload: AboutIn) -> CompanyOut:
    user = require_roles(request, [Role.COMPANY])
    company = owned_company(user)
    if company is None:
        raise bad_request("Save company details first", "company_required")
    for name, value in payload.model_dump().items():
        setattr(company, name, value.strip() if isinstance(value, str) else value)
    company.save(update_fields=[*payload.model_dump().keys(), "updated_at"])
    return CompanyOut.from_company(company)


@router.post("/evidence", response=VerificationStateOut, summary="Upload one verification document")
@rate_limit("evidence-upload", limit=30, window=3600, key=by_user)
def upload_evidence(request: HttpRequest, kind: Form[str], file: File[UploadedFile]) -> VerificationStateOut:
    user, company = _owner_company(request)
    if kind not in EVIDENCE_KINDS:
        raise bad_request("Choose a document type")
    services.add_evidence(user, company, kind, file)
    return _state(company)


@router.delete("/evidence/{evidence_id}", response=VerificationStateOut, summary="Delete an unsubmitted document")
def delete_evidence(request: HttpRequest, evidence_id: int) -> VerificationStateOut:
    user, company = _owner_company(request)
    services.delete_evidence(user, company, evidence_id)
    return _state(company)


@router.post("/verification/submit", response=SubmitOut, summary="Submit for verification review")
def submit(request: HttpRequest) -> SubmitOut:
    user, company = _owner_company(request)
    verification_request, checks = services.submit_for_review(user, company)
    return SubmitOut(request_id=verification_request.pk, checks=[CheckOut(**c.as_dict()) for c in checks])


@router.get("/members", response=list[MemberOut], summary="List reviewers and recruiters")
def list_members(request: HttpRequest) -> list[MemberOut]:
    _, company = _owner_company(request)
    memberships = CompanyMembership.objects.filter(company=company).select_related("user")
    return [MemberOut.from_membership(m) for m in memberships]


@router.post("/members", response=MemberOut, summary="Add a reviewer or recruiter by email")
def add_member(request: HttpRequest, payload: MemberIn) -> MemberOut:
    user, company = _owner_company(request)
    membership = services.add_member(user, company, payload.email, payload.role)
    return MemberOut.from_membership(membership)


@router.delete("/members/{user_id}", summary="Remove a reviewer or recruiter")
def remove_member(request: HttpRequest, user_id: int) -> dict[str, bool]:
    user, company = _owner_company(request)
    services.remove_member(user, company, user_id)
    return {"ok": True}


@router.get("/evidence/{evidence_id}/link", response=LinkOut, summary="Short-lived signed download link")
def evidence_link(request: HttpRequest, evidence_id: int) -> LinkOut:
    user = current_user(request)
    evidence = VerificationEvidence.objects.select_related("company").filter(pk=evidence_id).first()
    if evidence is None:
        raise not_found()
    if evidence.company.owner_id != user.pk and not has_role(user, Role.ADMIN):
        raise forbidden("Only the company owner and administrators can open verification documents")
    token = make_download_token(evidence.pk, user.pk)
    return LinkOut(url=f"/api/evidence/download?token={token}")


@download_router.get("/download", summary="Stream a document via a signed link")
def download(request: HttpRequest, token: str) -> HttpResponse:
    user = current_user(request)
    evidence_id, token_user = read_download_token(token)
    if token_user != user.pk:
        raise forbidden("This download link was issued to another account", "invalid_link")
    evidence = VerificationEvidence.objects.select_related("company").filter(pk=evidence_id).first()
    if evidence is None:
        raise not_found()
    if evidence.company.owner_id != user.pk and not has_role(user, Role.ADMIN):
        raise forbidden("Only the company owner and administrators can open verification documents")
    audit(
        "company.evidence_viewed",
        actor=user,
        subject_type="company",
        subject_id=evidence.company_id,
        details={"evidenceId": evidence.pk},
    )
    data = private_storage().open(evidence.storage_path).read()
    response = HttpResponse(data, content_type=evidence.mime)
    response["Content-Disposition"] = f'attachment; filename="{evidence.file_name.replace(chr(34), "")}"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return response
