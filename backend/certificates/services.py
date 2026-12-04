import hashlib
import hmac
from datetime import datetime
from typing import Any

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from pow_ml.events import EventType

from accounts.models import User
from accounts.roles import Role, has_role
from companies.permissions import can_review, membership_role
from core.errors import bad_request, conflict, forbidden
from events.services import log_event
from notifications.services import notify
from submissions.models import Evaluation, Submission
from submissions.rules import summary_of
from submissions.services import overall_percent

from .models import Certificate

FIRST_SEQUENCE = 401
ID_LOCK_KEY = "pow-certificate-id"


def verification_code(public_id: str, engineer_id: int, issued_at: datetime) -> str:
    message = f"{public_id}|{engineer_id}|{issued_at.isoformat()}".encode()
    digest = hmac.new(settings.CERTIFICATE_SIGNING_KEY.encode(), message, hashlib.sha256).hexdigest()
    return digest[:24]


def _next_public_id(now: datetime) -> str:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [ID_LOCK_KEY])
    sequences = [int(pid.rsplit("-", 1)[-1]) for pid in Certificate.objects.values_list("public_id", flat=True)]
    sequence = max([FIRST_SEQUENCE - 1, *sequences]) + 1
    return f"POW-{now.year}-{sequence:04d}"


def issue(reviewer: User, submission: Submission) -> Certificate:
    challenge = submission.challenge
    if not has_role(reviewer, Role.REVIEWER) or not can_review(reviewer, challenge.company):
        raise forbidden("Only a reviewer of the issuing company can approve certificates.", "not_reviewer")
    if submission.status != Submission.Status.ACCEPTED:
        raise bad_request("The contribution must be accepted before a certificate can be issued.", "not_accepted")
    if Certificate.objects.filter(submission=submission).exists():
        raise conflict("A certificate was already issued for this contribution.", "already_issued")
    evaluation: Evaluation | None = (
        Evaluation.objects.filter(submission=submission, decision=Evaluation.Decision.ACCEPTED)
        .order_by("-created_at")
        .first()
    )
    if evaluation is None:
        raise conflict("No accepted evaluation exists for this contribution.", "no_evaluation")
    now = timezone.now()
    with transaction.atomic():
        public_id = _next_public_id(now)
        certificate = Certificate.objects.create(
            submission=submission,
            engineer=submission.engineer,
            company=challenge.company,
            challenge=challenge,
            reviewer=reviewer,
            public_id=public_id,
            challenge_title=challenge.title,
            summary=summary_of(submission.explanation),
            technologies=list(challenge.technologies),
            reviewer_name=reviewer.name,
            overall_score=overall_percent(evaluation),
            verification_code=verification_code(public_id, submission.engineer_id, now),
            issued_at=now,
        )
        log_event(
            EventType.CERTIFICATE_ISSUED,
            actor_id=str(reviewer.pk),
            entity_id=str(certificate.pk),
            payload={"certificate_id": public_id, "challenge_id": str(challenge.pk)},
        )
    notify(
        [submission.engineer_id],
        kind="certificate",
        title="Certificate issued",
        body=f"{reviewer.name} approved certificate {public_id} for “{challenge.title}”.",
        link=f"/certificates/{public_id}",
    )
    return certificate


def verify_public(public_id: str, code: str) -> dict[str, Any]:
    certificate = Certificate.objects.select_related("company", "engineer").filter(public_id=public_id).first()
    if certificate is None:
        return {"valid": False, "reason": "not_found"}
    expected = verification_code(certificate.public_id, certificate.engineer_id, certificate.issued_at)
    if not hmac.compare_digest(expected, code.strip()):
        return {"valid": False, "reason": "code_mismatch"}
    if certificate.status != Certificate.Status.VALID:
        return {"valid": False, "reason": "revoked"}
    return {
        "valid": True,
        "public_id": certificate.public_id,
        "challenge_title": certificate.challenge_title,
        "company_name": certificate.company.legal_name,
        "engineer_name": certificate.engineer.name,
        "reviewer_name": certificate.reviewer_name,
        "overall_score": certificate.overall_score,
        "issued_at": certificate.issued_at.isoformat(),
        "summary": certificate.summary,
        "technologies": list(certificate.technologies),
        "synthetic": certificate.engineer.is_synthetic,
        "reason": None,
    }


def can_view(user: User, certificate: Certificate) -> bool:
    if certificate.engineer_id == user.pk or has_role(user, Role.ADMIN):
        return True
    return membership_role(user, certificate.company) is not None
