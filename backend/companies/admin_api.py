from django.http import HttpRequest
from ninja import Router

from accounts.permissions import require_roles
from accounts.roles import Role
from core.errors import not_found
from moderation.models import FraudFlag

from . import services
from .models import Company, VerificationRequest
from .schemas import AdminDecisionIn, AdminQueueItem, CompanyOut, request_out

router = Router(tags=["admin"])


@router.get(
    "/verification/queue", response=list[AdminQueueItem], summary="Companies awaiting or with a verification decision"
)
def queue(request: HttpRequest) -> list[AdminQueueItem]:
    require_roles(request, [Role.ADMIN])
    companies = Company.objects.select_related("owner").all()
    items: list[AdminQueueItem] = []
    for company in companies:
        latest = company.verification_requests.first()
        items.append(
            AdminQueueItem(
                company_id=company.pk,
                legal_name=company.legal_name,
                country=company.country,
                website=company.website,
                status=company.status,
                owner_email=company.owner.email,
                request_id=latest.pk if latest else None,
                submitted_at=latest.created_at if latest else None,
            )
        )
    order = {Company.Status.PENDING_REVIEW: 0, Company.Status.MORE_INFORMATION_REQUIRED: 1}
    items.sort(
        key=lambda i: (order.get(Company.Status(i.status), 2), -(i.submitted_at.timestamp() if i.submitted_at else 0))
    )
    return items


@router.get("/verification/{company_id}", summary="Company detail for review")
def detail(request: HttpRequest, company_id: int) -> dict[str, object]:
    require_roles(request, [Role.ADMIN])
    company = Company.objects.select_related("owner").filter(pk=company_id).first()
    if company is None:
        raise not_found()
    requests = [request_out(r) for r in VerificationRequest.objects.filter(company=company)]
    evidence = [
        {
            "id": e.pk,
            "request_id": e.request_id,
            "kind": e.kind,
            "file_name": e.file_name,
            "mime": e.mime,
            "size_bytes": e.size_bytes,
            "sha256": e.sha256,
        }
        for e in company.evidence.all()
    ]
    flags = list(
        FraudFlag.objects.filter(subject_type="company", subject_id=str(company.pk)).values(
            "id", "rule", "risk", "status", "reason"
        )
    )
    return {
        "company": CompanyOut.from_company(company).model_dump(mode="json"),
        "owner_email": company.owner.email,
        "requests": [r.model_dump(mode="json") for r in requests],
        "evidence": evidence,
        "flags": flags,
    }


@router.post("/verification/requests/{request_id}/decision", summary="Verify, request more information, or reject")
def decide(request: HttpRequest, request_id: int, payload: AdminDecisionIn) -> dict[str, bool]:
    admin = require_roles(request, [Role.ADMIN])
    services.decide(admin, request_id, payload.decision, payload.note.strip(), payload.acknowledge_failed_checks)
    return {"ok": True}
