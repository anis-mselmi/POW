import json
from datetime import timedelta
from typing import Any

import pytest
from django.core.management import call_command
from django.test import Client
from django.utils import timezone

from accounts.roles import Role, grant
from challenges.models import Challenge
from moderation.models import AuditLog, FraudFlag, Report
from moderation.risk import (
    ChallengeFacts,
    SubmissionFacts,
    challenge_indicators,
    jaccard,
    submission_indicators,
)
from tests.factories import ChallengeFactory, CompanyFactory, UserFactory, engineer

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _seed_banks() -> None:
    call_command("seed_quizzes")


def facts(**overrides: Any) -> ChallengeFacts:
    base: dict[str, Any] = {
        "id": "1",
        "company_id": "10",
        "title": "Grid alerts service",
        "summary": "Build an alerting service for grid telemetry.",
        "description": "A scoped challenge with a clear brief.",
        "category": "paid",
        "compensation_type": "paid",
        "compensation_amount": 500.0,
        "max_effort_hours": 20,
        "estimated_hours": 18,
        "has_vacancy": True,
    }
    base.update(overrides)
    return ChallengeFacts(**base)


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def admin() -> Any:
    user = UserFactory()
    grant(user, Role.ADMIN)
    return user


# ── pure risk rules ───────────────────────────────────────────────────────────


def test_clean_challenge_has_no_indicators() -> None:
    assert challenge_indicators(facts()) == []


def test_payment_requests_are_high_risk() -> None:
    found = challenge_indicators(facts(description="Please pay a registration fee of 50 EUR before the interview."))
    assert [(i.rule, i.risk) for i in found] == [("external-payment-request", "high")]


def test_guaranteed_job_promise_is_medium_risk() -> None:
    found = challenge_indicators(facts(summary="Guaranteed job at the end of this challenge."))
    assert ("misleading-opportunity", "medium") in [(i.rule, i.risk) for i in found]


def test_unpaid_effort_over_limit_escalates_with_size() -> None:
    medium = challenge_indicators(
        facts(compensation_type="unpaid", compensation_amount=0, max_effort_hours=12, estimated_hours=12)
    )
    high = challenge_indicators(
        facts(compensation_type="unpaid", compensation_amount=0, max_effort_hours=20, estimated_hours=20)
    )
    assert ("excessive-unpaid-workload", "medium") in [(i.rule, i.risk) for i in medium]
    assert ("excessive-unpaid-workload", "high") in [(i.rule, i.risk) for i in high]


def test_effort_cap_far_above_estimate_is_low_risk() -> None:
    found = challenge_indicators(facts(max_effort_hours=60, estimated_hours=10))
    assert ("effort-cap-inconsistent", "low") in [(i.rule, i.risk) for i in found]


def test_hiring_without_vacancy_is_low_risk() -> None:
    found = challenge_indicators(facts(category="hiring", has_vacancy=False))
    assert ("hiring-without-vacancy", "low") in [(i.rule, i.risk) for i in found]


def test_duplicate_postings_from_same_company_are_detected() -> None:
    twin = facts(id="2", title="Grid alerts service", summary="Build an alerting service for grid telemetry.")
    other_company = facts(id="3", company_id="99")
    found = challenge_indicators(facts(), [twin, other_company])
    assert ("duplicate-challenge-posting", "low") in [(i.rule, i.risk) for i in found]
    assert jaccard("grid alerts telemetry", "grid alerts telemetry") == 1.0


def test_shared_evidence_across_engineers_is_high_risk() -> None:
    pairs = submission_indicators(
        [
            SubmissionFacts("s1", "c1", "e1", ("https://github.com/a/b/pull/1",), "x"),
            SubmissionFacts("s2", "c1", "e2", ("https://github.com/a/b/pull/1/",), "y"),
        ]
    )
    rules = {(sid, i.rule, i.risk) for sid, i in pairs}
    assert ("s1", "evidence-claimed-by-multiple-engineers", "high") in rules
    assert ("s2", "evidence-claimed-by-multiple-engineers", "high") in rules


def test_identical_long_explanations_are_flagged_only_when_long_enough() -> None:
    long = "I built the ingest job with retries and idempotent writes and tests."
    pairs = submission_indicators(
        [SubmissionFacts("s1", "c1", "e1", (), long), SubmissionFacts("s2", "c2", "e2", (), long.upper())]
    )
    assert {i.rule for _, i in pairs} == {"identical-submission-text"}
    short = submission_indicators(
        [SubmissionFacts("s1", "c1", "e1", (), "short"), SubmissionFacts("s2", "c2", "e2", (), "short")]
    )
    assert short == []


# ── reports and repeated complaints ───────────────────────────────────────────


def test_three_distinct_reporters_raise_repeated_complaints() -> None:
    company = CompanyFactory()
    client_ids = []
    for _ in range(3):
        reporter = engineer()
        client_ids.append(reporter.pk)
        response = as_user(reporter).post(
            "/api/fraud/reports",
            data=json.dumps(
                {
                    "target_type": "company",
                    "target_id": str(company.pk),
                    "reason": "Misleading posting",
                    "details": "The posting promised salary that never appeared.",
                }
            ),
            content_type="application/json",
        )
        assert response.status_code == 200
    flag = FraudFlag.objects.get(rule="repeated-complaints", subject_type="company", subject_id=str(company.pk))
    assert flag.risk == "medium"
    assert flag.evidence["distinctReporters"] == 3


def test_one_reporter_cannot_manufacture_repeated_complaints() -> None:
    company = CompanyFactory()
    reporter = engineer()
    for _ in range(3):
        as_user(reporter).post(
            "/api/fraud/reports",
            data=json.dumps(
                {
                    "target_type": "company",
                    "target_id": str(company.pk),
                    "reason": "Spam",
                    "details": "Same complaint again and again.",
                }
            ),
            content_type="application/json",
        )
    assert not FraudFlag.objects.filter(rule="repeated-complaints").exists()


def test_report_validation_and_anonymous_access() -> None:
    valid = json.dumps(
        {"target_type": "company", "target_id": "1", "reason": "Spam", "details": "A reasonable detailed complaint."}
    )
    assert Client().post("/api/fraud/reports", data=valid, content_type="application/json").status_code == 401
    response = as_user(engineer()).post(
        "/api/fraud/reports",
        data=json.dumps({"target_type": "company", "target_id": "1", "reason": "x", "details": "short"}),
        content_type="application/json",
    )
    assert response.status_code == 400


# ── appeals and admin resolution ──────────────────────────────────────────────


def _flag_for(user: Any, status: str = "open") -> FraudFlag:
    return FraudFlag.objects.create(
        rule="repeated-inaccessible-evidence",
        risk="low",
        reason="3 pull requests could not be accessed.",
        subject_type="user",
        subject_id=str(user.pk),
        subject_user=user,
        status=status,
    )


def test_only_the_subject_can_appeal_and_confirmed_flags_go_back_to_investigation() -> None:
    owner = engineer()
    flag = _flag_for(owner, status="confirmed")
    text = "The PRs were in a private repository I could not reach."
    assert (
        as_user(engineer())
        .post(f"/api/fraud/flags/{flag.pk}/appeal", data=json.dumps({"text": text}), content_type="application/json")
        .status_code
        == 404
    )
    assert (
        as_user(owner)
        .post(f"/api/fraud/flags/{flag.pk}/appeal", data=json.dumps({"text": text}), content_type="application/json")
        .status_code
        == 200
    )
    flag.refresh_from_db()
    assert flag.status == "investigating"
    assert flag.appeal_text == text
    assert as_user(owner).get("/api/fraud/my-flags").json()[0]["appeal_text"] == text


def test_appeal_needs_real_context() -> None:
    owner = engineer()
    flag = _flag_for(owner)
    response = as_user(owner).post(
        f"/api/fraud/flags/{flag.pk}/appeal", data=json.dumps({"text": "too short"}), content_type="application/json"
    )
    assert response.status_code == 400


def test_admin_resolution_needs_a_note_and_is_audited() -> None:
    flag = _flag_for(engineer())
    client = as_user(admin())
    weak = client.patch(
        f"/api/admin/fraud/flags/{flag.pk}",
        data=json.dumps({"status": "dismissed", "note": "ok"}),
        content_type="application/json",
    )
    assert weak.status_code == 400
    good = client.patch(
        f"/api/admin/fraud/flags/{flag.pk}",
        data=json.dumps({"status": "dismissed", "note": "Checked; the repository is private to the company."}),
        content_type="application/json",
    )
    assert good.status_code == 200
    flag.refresh_from_db()
    assert flag.status == "dismissed"
    assert AuditLog.objects.filter(action="fraud.flag_dismissed").exists()


def test_admin_routes_are_closed_to_everyone_else() -> None:
    assert as_user(engineer()).get("/api/admin/fraud/flags").status_code == 403
    assert as_user(engineer()).get("/api/admin/audit").status_code == 403


def test_report_resolution_and_audit_listing() -> None:
    reporter = engineer()
    report = Report.objects.create(
        reporter=reporter, target_type="user", target_id="5", reason="Spam", details="Repeated unsolicited messages."
    )
    client = as_user(admin())
    assert (
        client.patch(
            f"/api/admin/fraud/reports/{report.pk}",
            data=json.dumps({"status": "resolved", "note": "Warned the account."}),
            content_type="application/json",
        ).status_code
        == 200
    )
    report.refresh_from_db()
    assert report.status == "resolved"
    listed = client.get("/api/admin/fraud/reports").json()
    assert listed[0]["reporter_email"] == reporter.email
    assert isinstance(client.get("/api/admin/audit", {"limit": 5}).json(), list)


# ── publish-time risk and batch scan ──────────────────────────────────────────


def test_publishing_a_risky_challenge_records_flags_but_still_publishes() -> None:
    company = CompanyFactory()
    client = as_user(company.owner)
    body = {
        "title": "Crypto payouts engineer",
        "summary": "Work with us for instant hire and no interview.",
        "description": "Please send a registration fee via Western Union to confirm your seat.",
        "field": "Backend",
        "category": "paid",
        "difficulty": "intermediate",
        "technologies": ["Python"],
        "estimated_hours": 10,
        "max_effort_hours": 10,
        "compensation_type": "paid",
        "compensation_amount": "300.00",
        "compensation_currency": "EUR",
        "deadline": (timezone.now() + timedelta(days=20)).isoformat(),
        "quiz_id": "quiz-java",
        "publish": True,
    }
    response = client.post("/api/company/challenges", data=json.dumps(body), content_type="application/json")
    assert response.status_code == 200
    assert response.json()["status"] == "published"
    rules = set(FraudFlag.objects.filter(subject_type="challenge").values_list("rule", flat=True))
    assert {"external-payment-request", "misleading-opportunity"} <= rules


def test_challenge_check_preview_is_for_company_users_and_does_not_persist() -> None:
    company = CompanyFactory()
    body = {
        "title": "Ok",
        "summary": "A short but plausible summary.",
        "description": "Pay a registration fee now.",
        "compensation_type": "paid",
        "compensation_amount": "100",
        "max_effort_hours": 5,
        "estimated_hours": 5,
    }
    response = as_user(company.owner).post(
        "/api/fraud/challenge-check", data=json.dumps(body), content_type="application/json"
    )
    assert response.status_code == 200
    assert any(i["rule"] == "external-payment-request" for i in response.json())
    assert not FraudFlag.objects.exists()
    assert (
        as_user(engineer())
        .post("/api/fraud/challenge-check", data=json.dumps(body), content_type="application/json")
        .status_code
        == 403
    )


def test_scan_fraud_command_flags_cross_engineer_evidence_and_risky_challenges(capsys: Any) -> None:
    risky = ChallengeFactory(description="Send a registration fee to join.")
    assert Challenge.objects.filter(pk=risky.pk).exists()
    call_command("scan_fraud")
    assert FraudFlag.objects.filter(rule="external-payment-request", subject_id=str(risky.pk)).exists()
    before = FraudFlag.objects.count()
    call_command("scan_fraud")
    assert FraudFlag.objects.count() == before
    assert "Challenge flags" in capsys.readouterr().out
