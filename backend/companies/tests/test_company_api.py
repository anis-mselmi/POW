import json
from typing import Any
from unittest.mock import patch

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client

from accounts.models import User
from accounts.roles import Role, grant
from companies.models import Company, CompanyMembership, VerificationEvidence, VerificationRequest
from moderation.models import AuditLog, FraudFlag
from tests.factories import CompanyFactory, UserFactory

pytestmark = pytest.mark.django_db

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
PDF = b"%PDF-1.7\n" + b"0" * 64
TEXT = b"not a document"
PROFILE = {
    "legal_name": "Orbitly SARL",
    "country": "TN",
    "registration_number": "",
    "website": "https://orbitly.io",
    "email_domain": "orbitly.io",
    "address": "12 Rue de la Paix, Tunis",
    "representative_name": "Nadia Karimi",
    "representative_role": "CTO",
}
CLEAN_CHECKS = [
    {"key": "documents", "label": "Supporting documents", "status": "pass", "detail": "1 document(s) uploaded"},
    {"key": "duplicates", "label": "Duplicate registrations", "status": "pass", "detail": "none"},
]


def as_user(user: User) -> Client:
    client = Client()
    client.force_login(user)
    return client


def upload(client: Client, data: bytes, name: str = "doc.png", kind: str = "business-registration") -> Any:
    mime = "application/pdf" if data.startswith(b"%PDF") else "image/png"
    return client.post(
        "/api/company/evidence",
        data={"kind": kind, "file": SimpleUploadedFile(name, data, content_type=mime)},
    )


def put_profile(client: Client, **overrides: object) -> Any:
    body = {**PROFILE, **overrides}
    return client.put("/api/company/profile", data=json.dumps(body), content_type="application/json")


def test_anonymous_company_endpoints_are_unauthorised() -> None:
    response = Client().get("/api/company/verification")
    assert response.status_code == 401
    assert response.json()["error"] == "unauthorized"


def test_engineer_cannot_use_company_endpoints() -> None:
    engineer = UserFactory()

    grant(engineer, Role.ENGINEER)
    response = as_user(engineer).get("/api/company/verification")
    assert response.status_code == 403


def test_company_owner_creates_profile_with_normalised_fields() -> None:
    owner = UserFactory(email="owner@orbitly.io")

    grant(owner, Role.COMPANY)
    response = put_profile(as_user(owner))
    assert response.status_code == 200
    body = response.json()
    assert body["normalized_name"] == "orbitly"
    assert body["website_domain"] == "orbitly.io"
    assert body["status"] == "UNVERIFIED"
    assert AuditLog.objects.filter(action="company.created").exists()


def test_profile_rejects_ip_address_website() -> None:
    owner = UserFactory(email="ip@orbitly.io")

    grant(owner, Role.COMPANY)
    response = put_profile(as_user(owner), website="https://10.0.0.1")
    assert response.status_code == 400
    assert response.json()["error"] == "validation"
    assert response.json()["message"].startswith("website:")


def test_profile_is_locked_while_under_review() -> None:
    company = CompanyFactory(status=Company.Status.PENDING_REVIEW)
    response = put_profile(as_user(company.owner), legal_name="Changed Name")
    assert response.status_code == 409
    assert response.json()["error"] == "locked"


def test_reviewer_cannot_edit_company_profile() -> None:
    company = CompanyFactory()
    reviewer = UserFactory()

    grant(reviewer, Role.REVIEWER)
    CompanyMembership.objects.create(company=company, user=reviewer, role="reviewer")
    response = put_profile(as_user(reviewer))
    assert response.status_code == 403


def test_upload_rejects_non_document_by_content_and_unknown_kind() -> None:
    company = CompanyFactory()
    client = as_user(company.owner)
    bad_type = upload(client, TEXT, name="evil.png")
    assert bad_type.status_code == 400
    assert bad_type.json()["error"] == "invalid_file_type"

    bad_kind = client.post(
        "/api/company/evidence",
        data={"kind": "selfie", "file": SimpleUploadedFile("a.png", PNG, content_type="image/png")},
    )
    assert bad_kind.status_code == 400
    assert bad_kind.json()["message"] == "Choose a document type"


def test_upload_stores_document_hash_and_private_path(private_media: object) -> None:
    company = CompanyFactory()
    response = upload(as_user(company.owner), PDF, name="../../registry.pdf", kind="tax-certificate")
    assert response.status_code == 200
    evidence = VerificationEvidence.objects.get(company=company)
    assert evidence.mime == "application/pdf"
    assert evidence.file_name == "registry.pdf"
    assert len(evidence.sha256) == 64
    assert evidence.storage_path.startswith(f"company-evidence/{company.pk}/")


def test_maximum_eight_documents_per_company() -> None:
    company = CompanyFactory()
    client = as_user(company.owner)
    for _ in range(8):
        assert upload(client, PNG).status_code == 200
    ninth = upload(client, PNG)
    assert ninth.status_code == 400
    assert ninth.json()["message"] == "Maximum of 8 documents per company"


def test_identical_document_for_another_company_raises_fraud_flag() -> None:
    first = CompanyFactory()
    second = CompanyFactory(
        owner=UserFactory(email="second@orbitly.io"),
        legal_name="Second Co",
        website="https://second.example",
        website_domain="second.example",
        email_domain="second.example",
        normalized_name="second",
    )
    assert upload(as_user(first.owner), PNG).status_code == 200
    assert upload(as_user(second.owner), PNG).status_code == 200
    flag = FraudFlag.objects.get(rule="document-reused-by-another-company")
    assert flag.risk == "high"
    assert flag.subject_id == str(second.pk)


def test_submit_requires_a_document() -> None:
    company = CompanyFactory()
    response = as_user(company.owner).post("/api/company/verification/submit")
    assert response.status_code == 400
    assert response.json()["error"] == "documents_required"


def test_submit_creates_request_locks_documents_and_flags_failed_checks() -> None:
    company = CompanyFactory(
        owner=UserFactory(email="ceo@gmail.com"), email_domain="gmail.com", website="https://orbitly.io"
    )
    client = as_user(company.owner)
    upload(client, PNG)
    with patch("companies.services.resolver_lookup", return_value=1):
        response = client.post("/api/company/verification/submit")
    assert response.status_code == 200
    body = response.json()
    assert body["checks"]
    company.refresh_from_db()
    assert company.status == Company.Status.PENDING_REVIEW
    request = VerificationRequest.objects.get(pk=body["request_id"])
    assert request.evidence.count() == 1
    assert FraudFlag.objects.filter(rule="suspicious-email-domain", subject_id=str(company.pk)).exists()
    assert upload(client, PNG).json()["message"] == "Documents are locked while the request is under review"


def test_owner_can_add_reviewer_and_membership_grants_group() -> None:
    company = CompanyFactory()
    reviewer = UserFactory(email="reviewer@orbitly.io")
    response = as_user(company.owner).post(
        "/api/company/members",
        data=json.dumps({"email": "REVIEWER@orbitly.io", "role": "reviewer"}),
        content_type="application/json",
    )
    assert response.status_code == 200
    assert response.json()["role"] == "reviewer"
    assert reviewer.groups.filter(name="reviewer").exists()


@pytest.mark.parametrize("existing_role", [Role.ENGINEER, Role.COMPANY, Role.ADMIN])
def test_members_must_not_already_hold_another_role(existing_role: Role) -> None:
    company = CompanyFactory()
    person = UserFactory(email=f"{existing_role.value}@example.com")

    grant(person, existing_role)
    response = as_user(company.owner).post(
        "/api/company/members",
        data=json.dumps({"email": person.email, "role": "recruiter"}),
        content_type="application/json",
    )
    assert response.status_code == 409
    assert response.json()["error"] == "role_conflict"


def test_owner_can_remove_member_and_group_is_revoked() -> None:
    company = CompanyFactory()
    recruiter = UserFactory(email="recruiter@orbitly.io")
    client = as_user(company.owner)
    client.post(
        "/api/company/members",
        data=json.dumps({"email": recruiter.email, "role": "recruiter"}),
        content_type="application/json",
    )
    assert recruiter.groups.filter(name="recruiter").exists()
    response = client.delete(f"/api/company/members/{recruiter.pk}")
    assert response.status_code == 200
    assert not recruiter.groups.filter(name="recruiter").exists()


def test_owner_and_admin_get_signed_link_others_do_not() -> None:
    company = CompanyFactory()
    other = CompanyFactory(
        owner=UserFactory(email="other@corp.test"),
        website="https://other.example",
        website_domain="other.example",
        email_domain="other.example",
        normalized_name="other",
    )
    upload(as_user(company.owner), PNG)
    evidence = VerificationEvidence.objects.get(company=company)
    assert as_user(company.owner).get(f"/api/company/evidence/{evidence.pk}/link").status_code == 200
    assert as_user(other.owner).get(f"/api/company/evidence/{evidence.pk}/link").status_code == 403

    admin = UserFactory(email="admin@example.com")

    grant(admin, Role.ADMIN)
    assert as_user(admin).get(f"/api/company/evidence/{evidence.pk}/link").status_code == 200


def test_signed_download_streams_for_owner_with_safe_headers() -> None:
    company = CompanyFactory()
    client = as_user(company.owner)
    upload(client, PNG, name="registry.png")
    evidence = VerificationEvidence.objects.get(company=company)
    link = client.get(f"/api/company/evidence/{evidence.pk}/link").json()["url"]
    response = client.get(link)
    assert response.status_code == 200
    assert response.content.startswith(b"\x89PNG")
    assert response["X-Content-Type-Options"] == "nosniff"
    assert response["Cache-Control"] == "private, no-store"
    assert response["Content-Disposition"] == 'attachment; filename="registry.png"'
    assert AuditLog.objects.filter(action="company.evidence_viewed").exists()


def test_signed_download_rejected_for_other_user_and_expired_token() -> None:
    company = CompanyFactory()
    client = as_user(company.owner)
    upload(client, PNG)
    evidence = VerificationEvidence.objects.get(company=company)
    link = client.get(f"/api/company/evidence/{evidence.pk}/link").json()["url"]

    stolen = as_user(UserFactory(email="thief@example.com")).get(link)
    assert stolen.status_code == 403
    assert stolen.json()["error"] == "invalid_link"

    with patch("django.core.signing.time.time", return_value=10**10):
        expired = client.get(link)
    assert expired.status_code == 403


def test_signed_download_requires_signed_in_user() -> None:
    company = CompanyFactory()
    upload(as_user(company.owner), PNG)
    evidence = VerificationEvidence.objects.get(company=company)
    link = as_user(company.owner).get(f"/api/company/evidence/{evidence.pk}/link").json()["url"]
    assert Client().get(link).status_code == 401


def _admin() -> User:

    admin = UserFactory(email="admin@example.com")
    grant(admin, Role.ADMIN)
    return admin


def _pending(company: Company, checks: list[dict[str, str]] | None = None) -> VerificationRequest:
    request = VerificationRequest.objects.create(
        company=company, status=Company.Status.PENDING_REVIEW, submitted_by=company.owner, checks=checks or CLEAN_CHECKS
    )
    company.status = Company.Status.PENDING_REVIEW
    company.save()
    return request


def test_non_admin_cannot_reach_admin_queue() -> None:
    company = CompanyFactory()
    assert as_user(company.owner).get("/api/admin/verification/queue").status_code == 403


def test_admin_queue_lists_pending_first() -> None:
    pending = CompanyFactory(owner=UserFactory(email="a@orbitly.io"))
    _pending(pending)
    CompanyFactory(
        owner=UserFactory(email="b@second.io"),
        website="https://second.io",
        website_domain="second.io",
        email_domain="second.io",
        normalized_name="second",
    )
    response = as_user(_admin()).get("/api/admin/verification/queue")
    assert response.status_code == 200
    assert response.json()[0]["company_id"] == pending.pk


def test_admin_cannot_decide_on_own_company() -> None:
    admin = _admin()
    company = CompanyFactory(owner=admin)
    request = _pending(company)
    response = as_user(admin).post(
        f"/api/admin/verification/requests/{request.pk}/decision",
        data=json.dumps({"decision": "VERIFIED", "note": "", "acknowledge_failed_checks": False}),
        content_type="application/json",
    )
    assert response.status_code == 403
    assert response.json()["error"] == "forbidden"


def test_verified_requires_documents(private_media: object) -> None:
    company = CompanyFactory()
    request = _pending(company)
    response = as_user(_admin()).post(
        f"/api/admin/verification/requests/{request.pk}/decision",
        data=json.dumps({"decision": "VERIFIED", "note": "", "acknowledge_failed_checks": False}),
        content_type="application/json",
    )
    assert response.status_code == 400
    assert response.json()["error"] == "documents_required"


def test_verified_with_failed_checks_needs_acknowledgement_and_note() -> None:
    company = CompanyFactory()
    request = _pending(
        company, checks=[{"key": "duplicates", "label": "Duplicate registrations", "status": "fail", "detail": "x"}]
    )
    VerificationEvidence.objects.create(
        company=company,
        request=request,
        kind="other",
        file_name="a.png",
        mime="image/png",
        size_bytes=10,
        sha256="0" * 64,
        storage_path="p/1",
        uploaded_by=company.owner,
    )
    admin = _admin()
    url = f"/api/admin/verification/requests/{request.pk}/decision"

    without_ack = as_user(admin).post(
        url,
        data=json.dumps(
            {"decision": "VERIFIED", "note": "Checked the registry manually", "acknowledge_failed_checks": False}
        ),
        content_type="application/json",
    )
    assert without_ack.status_code == 400
    assert without_ack.json()["error"] == "failed_checks"

    ok = as_user(admin).post(
        url,
        data=json.dumps(
            {"decision": "VERIFIED", "note": "Registry matched after manual review", "acknowledge_failed_checks": True}
        ),
        content_type="application/json",
    )
    assert ok.status_code == 200
    company.refresh_from_db()
    assert company.status == Company.Status.VERIFIED
    assert company.verified_by == admin
    assert AuditLog.objects.filter(action="company.verification_verified", actor=admin).exists()


def test_non_verified_decisions_need_a_real_note() -> None:
    company = CompanyFactory()
    request = _pending(company)
    response = as_user(_admin()).post(
        f"/api/admin/verification/requests/{request.pk}/decision",
        data=json.dumps({"decision": "REJECTED", "note": "short", "acknowledge_failed_checks": False}),
        content_type="application/json",
    )
    assert response.status_code == 400
    assert response.json()["message"].startswith("Explain the decision")


def test_rejection_then_second_decision_is_conflict() -> None:
    company = CompanyFactory()
    request = _pending(company)
    admin = _admin()
    url = f"/api/admin/verification/requests/{request.pk}/decision"
    first = as_user(admin).post(
        url,
        data=json.dumps(
            {"decision": "REJECTED", "note": "Registration number does not exist", "acknowledge_failed_checks": False}
        ),
        content_type="application/json",
    )
    assert first.status_code == 200
    company.refresh_from_db()
    assert company.status == Company.Status.REJECTED
    second = as_user(admin).post(
        url,
        data=json.dumps({"decision": "VERIFIED", "note": "Changed my mind later", "acknowledge_failed_checks": True}),
        content_type="application/json",
    )
    assert second.status_code == 409
    assert second.json()["error"] == "already_decided"


def test_company_detail_for_admin_includes_flags_and_evidence() -> None:
    company = CompanyFactory()
    _pending(company)
    response = as_user(_admin()).get(f"/api/admin/verification/{company.pk}")
    assert response.status_code == 200
    assert response.json()["owner_email"] == company.owner.email
    assert "flags" in response.json()
