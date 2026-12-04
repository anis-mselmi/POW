import json
from collections.abc import Iterator
from typing import Any
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.test import Client
from pow_ml.events import EventType

from certificates import services as cert_services
from certificates.models import Certificate
from challenges.models import Application
from events.models import Event
from submissions.evidence import Response
from submissions.models import Submission
from tests.factories import (
    RUBRIC_FOUR,
    ChallengeFactory,
    CompanyFactory,
    UserFactory,
    engineer,
    qualified_engineer,
    reviewer_for,
)

pytestmark = pytest.mark.django_db

EXPLANATION = "I built the ingest job with retries, idempotent writes and tests for every edge case."
PR = "https://github.com/acme/grid/pull/12"


@pytest.fixture
def banks() -> None:
    call_command("seed_quizzes")


@pytest.fixture(autouse=True)
def offline() -> Iterator[None]:
    with patch("submissions.evidence.default_fetch", side_effect=_not_found):
        yield


def _not_found(url: str, headers: Any) -> Response:
    return Response(status=404, headers={}, data=None)


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def submitted_work(challenge: Any, user: Any) -> Submission:
    response = as_user(user).post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION}),
        content_type="application/json",
    )
    assert response.status_code == 200
    return Submission.objects.get(pk=response.json()["id"])


def review(reviewer: Any, submission: Submission, decision: str, scores: dict[str, int] | None = None) -> Any:
    return as_user(reviewer).post(
        f"/api/reviewer/submissions/{submission.pk}/evaluation",
        data=json.dumps(
            {
                "scores": scores or RUBRIC_FOUR,
                "feedback": "Clear structure and sensible tests for the ingest path.",
                "decision": decision,
                "recommend_interview": True,
            }
        ),
        content_type="application/json",
    )


def accepted_submission(banks_fixture: None = None) -> tuple[Submission, Any]:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    submission = submitted_work(challenge, user)
    reviewer = reviewer_for(company)
    response = review(reviewer, submission, "accepted")
    assert response.status_code == 200, response.content
    submission.refresh_from_db()
    return submission, reviewer


def test_reviewer_queue_is_limited_to_companies_they_review(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    submitted_work(challenge, qualified_engineer(challenge))
    other_company = CompanyFactory(
        owner=UserFactory(email="other@corp.example"),
        website="https://corp.example",
        website_domain="corp.example",
        email_domain="corp.example",
        normalized_name="corp",
    )
    outsider = reviewer_for(other_company)
    assert as_user(outsider).get("/api/reviewer/submissions").json() == []
    mine = reviewer_for(company)
    assert len(as_user(mine).get("/api/reviewer/submissions").json()) == 1


def test_engineers_and_company_owners_cannot_review(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    submission = submitted_work(challenge, qualified_engineer(challenge))
    assert as_user(company.owner).get(f"/api/reviewer/submissions/{submission.pk}").status_code == 403


def test_reviewer_from_another_company_is_refused(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    submission = submitted_work(challenge, qualified_engineer(challenge))
    other = CompanyFactory(
        owner=UserFactory(email="x@corp.example"),
        website="https://corp.example",
        website_domain="corp.example",
        email_domain="corp.example",
        normalized_name="corp",
    )
    outsider = reviewer_for(other)
    response = review(outsider, submission, "accepted")
    assert response.status_code == 403
    assert response.json()["error"] == "wrong_company"


def test_evaluating_a_submitted_solution_starts_review_and_completes_application(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    submission = submitted_work(challenge, user)
    reviewer = reviewer_for(company)
    response = review(reviewer, submission, "accepted")
    assert response.status_code == 200
    assert response.json()["percent"] == 80
    submission.refresh_from_db()
    assert submission.status == "accepted"
    assert [h.status for h in submission.history.all()] == ["draft", "submitted", "under-review", "accepted"]
    assert Application.objects.get(challenge=challenge, engineer=user).status == "completed"


def test_rejection_marks_application_not_selected(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    submission = submitted_work(challenge, user)
    review(reviewer_for(company), submission, "rejected")
    assert Application.objects.get(challenge=challenge, engineer=user).status == "not-selected"


def test_revision_request_lets_engineer_resubmit(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    submission = submitted_work(challenge, user)
    reviewer = reviewer_for(company)
    assert review(reviewer, submission, "revision-requested").status_code == 200
    client = as_user(user)
    edit = client.put(
        f"/api/challenges/{challenge.pk}/submission",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION + " Added the missing retry test."}),
        content_type="application/json",
    )
    assert edit.status_code == 200
    again = client.post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION}),
        content_type="application/json",
    )
    assert again.status_code == 200
    assert again.json()["status"] == "submitted"
    assert again.json()["history"][-1]["note"] == "Revised submission"


def test_invalid_evaluations_are_rejected(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    submission = submitted_work(challenge, qualified_engineer(challenge))
    reviewer = reviewer_for(company)
    short = as_user(reviewer).post(
        f"/api/reviewer/submissions/{submission.pk}/evaluation",
        data=json.dumps({"scores": RUBRIC_FOUR, "feedback": "ok", "decision": "accepted"}),
        content_type="application/json",
    )
    assert short.status_code == 400
    out_of_range = review(reviewer, submission, "accepted", scores={**RUBRIC_FOUR, "testing": 6})
    assert out_of_range.status_code == 400
    unknown = review(reviewer, submission, "maybe")
    assert unknown.status_code == 400


def test_draft_cannot_be_evaluated(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    user = qualified_engineer(challenge)
    as_user(user).put(
        f"/api/challenges/{challenge.pk}/submission",
        data=json.dumps({"pr_url": PR, "explanation": ""}),
        content_type="application/json",
    )
    draft = Submission.objects.get(challenge=challenge, engineer=user)
    response = review(reviewer_for(company), draft, "accepted")
    assert response.status_code == 409


def test_certificate_requires_acceptance_and_company_reviewer(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company)
    submission = submitted_work(challenge, qualified_engineer(challenge))
    reviewer = reviewer_for(company)
    not_yet = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate")
    assert not_yet.status_code == 400
    assert not_yet.json()["error"] == "not_accepted"


def test_issued_certificate_has_public_id_score_and_summary(banks: None) -> None:
    submission, reviewer = accepted_submission()
    response = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate")
    assert response.status_code == 200
    body = response.json()
    assert body["public_id"].startswith("POW-")
    assert body["public_id"].endswith("-0401")
    assert body["overall_score"] == 80
    assert body["summary"] == EXPLANATION
    assert body["verification_code"] is None
    assert Event.objects.filter(type=EventType.CERTIFICATE_ISSUED.value).count() == 1


def test_second_certificate_for_same_work_is_a_conflict(banks: None) -> None:
    submission, reviewer = accepted_submission()
    client = as_user(reviewer)
    client.post(f"/api/reviewer/submissions/{submission.pk}/certificate")
    again = client.post(f"/api/reviewer/submissions/{submission.pk}/certificate")
    assert again.status_code == 409
    assert again.json()["error"] == "already_issued"


def test_public_ids_increase_sequentially(banks: None) -> None:
    first, reviewer = accepted_submission()
    second_company = first.challenge.company
    second_challenge = ChallengeFactory(company=second_company)
    second_user = qualified_engineer(second_challenge)
    second = submitted_work(second_challenge, second_user)
    review(reviewer, second, "accepted")
    client = as_user(reviewer)
    one = client.post(f"/api/reviewer/submissions/{first.pk}/certificate").json()["public_id"]
    two = client.post(f"/api/reviewer/submissions/{second.pk}/certificate").json()["public_id"]
    assert int(two.rsplit("-", 1)[1]) == int(one.rsplit("-", 1)[1]) + 1


def test_engineer_sees_code_and_verification_path(banks: None) -> None:
    submission, reviewer = accepted_submission()
    issued = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()
    owner = Certificate.objects.get(public_id=issued["public_id"]).engineer
    mine = as_user(owner).get(f"/api/certificates/{issued['public_id']}").json()
    assert mine["verification_code"]
    assert mine["engineer_name"] == owner.name and mine["synthetic"] is False
    assert mine["verification_path"].startswith(f"/verify/{issued['public_id']}?code=")
    listed = as_user(owner).get("/api/me/certificates").json()
    assert [c["public_id"] for c in listed] == [issued["public_id"]]


def test_company_members_see_details_without_the_code(banks: None) -> None:
    submission, reviewer = accepted_submission()
    issued = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()
    view = as_user(reviewer).get(f"/api/certificates/{issued['public_id']}").json()
    assert view["verification_code"] is None
    assert view["challenge_title"] == submission.challenge.title


def test_strangers_cannot_open_a_certificate(banks: None) -> None:
    submission, reviewer = accepted_submission()
    issued = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()
    stranger = engineer()
    assert as_user(stranger).get(f"/api/certificates/{issued['public_id']}").status_code == 403


def test_public_verification_accepts_only_the_signed_code(banks: None) -> None:
    submission, reviewer = accepted_submission()
    issued = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()
    owner = Certificate.objects.get(public_id=issued["public_id"]).engineer
    code = as_user(owner).get(f"/api/certificates/{issued['public_id']}").json()["verification_code"]
    anonymous = Client()
    good = anonymous.get(f"/api/verify/{issued['public_id']}", {"code": code}).json()
    assert good["valid"] is True
    assert good["engineer_name"] == owner.name
    assert good["synthetic"] is False and good["summary"] == EXPLANATION and good["technologies"]
    assert "summary" not in {k for k, v in anonymous.get(f"/api/verify/{issued['public_id']}").json().items() if v}
    forged = anonymous.get(f"/api/verify/{issued['public_id']}", {"code": "0" * 24}).json()
    assert forged["valid"] is False
    assert forged["reason"] == "code_mismatch"
    unknown = anonymous.get("/api/verify/POW-2026-9999", {"code": code}).json()
    assert unknown["valid"] is False
    assert unknown["reason"] == "not_found"


def test_revoked_certificate_does_not_verify(banks: None) -> None:
    submission, reviewer = accepted_submission()
    issued = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()
    certificate = Certificate.objects.get(public_id=issued["public_id"])
    code = cert_services.verification_code(certificate.public_id, certificate.engineer_id, certificate.issued_at)
    certificate.status = Certificate.Status.REVOKED
    certificate.save()
    result = Client().get(f"/api/verify/{issued['public_id']}", {"code": code}).json()
    assert result["valid"] is False
    assert result["reason"] == "revoked"


def test_changing_a_stored_field_breaks_the_signature(banks: None) -> None:
    submission, reviewer = accepted_submission()
    issued = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()
    certificate = Certificate.objects.get(public_id=issued["public_id"])
    code = cert_services.verification_code(certificate.public_id, certificate.engineer_id, certificate.issued_at)
    other = UserFactory(email="someone-else@example.com")
    Certificate.objects.filter(pk=certificate.pk).update(engineer=other)
    assert Client().get(f"/api/verify/{issued['public_id']}", {"code": code}).json()["valid"] is False


def test_engineer_workspace_shows_feedback_then_the_certificate(banks: None) -> None:
    submission, reviewer = accepted_submission()
    engineer_client = as_user(submission.engineer)
    url = f"/api/challenges/{submission.challenge_id}/workspace"
    before = engineer_client.get(url).json()
    assert [e["decision"] for e in before["evaluations"]] == ["accepted"]
    assert before["evaluations"][0]["reviewer_name"] == reviewer.name
    assert before["certificate_id"] is None
    public_id = as_user(reviewer).post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()["public_id"]
    assert engineer_client.get(url).json()["certificate_id"] == public_id


def test_queue_and_detail_carry_quiz_milestones_and_certificate_state(banks: None) -> None:
    submission, reviewer = accepted_submission()
    client = as_user(reviewer)
    row = next(r for r in client.get("/api/reviewer/submissions").json() if r["id"] == submission.pk)
    assert row["has_certificate"] is False and row["best_quiz_score"] == 100
    detail = client.get(f"/api/reviewer/submissions/{submission.pk}").json()
    assert detail["can_issue_certificate"] is True and detail["certificate_id"] is None
    assert [a["passed"] for a in detail["quiz_attempts"]] == [True]
    assert [m["title"] for m in detail["milestones"]] == [m.title for m in submission.challenge.milestones.all()]
    assert detail["history"][-1]["status"] == "accepted"
    public_id = client.post(f"/api/reviewer/submissions/{submission.pk}/certificate").json()["public_id"]
    detail = client.get(f"/api/reviewer/submissions/{submission.pk}").json()
    assert detail["certificate_id"] == public_id and detail["can_issue_certificate"] is False
    row = next(r for r in client.get("/api/reviewer/submissions").json() if r["id"] == submission.pk)
    assert row["has_certificate"] is True
