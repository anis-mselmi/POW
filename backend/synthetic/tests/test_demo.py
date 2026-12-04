import json
from datetime import UTC, datetime

import pytest
from django.core.management import call_command
from django.test import Client
from django.test.utils import override_settings
from django.utils import timezone

from accounts.models import User
from accounts.roles import Role, has_role
from ai import pilot
from certificates.models import Certificate
from challenges.models import Challenge, SavedChallenge
from companies.models import Company, CompanyMembership
from recruitment.models import Invitation, PipelineEntry
from submissions.models import Evaluation, Submission
from synthetic.demo import load, seed
from synthetic.purge import purge

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo() -> None:
    call_command("seed_quizzes")
    seed(now=datetime(2026, 12, 4, tzinfo=UTC))


def test_seed_matches_the_fixture_and_is_synthetic(demo: None) -> None:
    data = load()
    assert User.objects.filter(is_demo=True, email__in=[u["email"] for u in data["users"]]).count() == len(
        data["users"]
    )
    assert not User.objects.filter(is_demo=True, is_synthetic=False).exists()
    assert Challenge.objects.filter(status=Challenge.Status.PUBLISHED).count() == len(data["challenges"])
    nadia = User.objects.get(email="nadia@novagrid.example")
    assert has_role(nadia, Role.COMPANY) and nadia.company.legal_name == "NovaGrid Systems"
    rafael = User.objects.get(email="rafael@novagrid.example")
    assert CompanyMembership.objects.get(user=rafael).role == CompanyMembership.Role.REVIEWER
    assert SavedChallenge.objects.filter(user__email="yasmine@demo.pow.example").count() == 2
    assert pilot.counters()["counts"]["ranking_outcomes"] == 0


def test_deadlines_move_with_the_seed_day(demo: None) -> None:
    spring = Challenge.objects.get(title="Optimize a Spring Boot REST API")
    assert spring.deadline == datetime(2026, 12, 4, tzinfo=UTC) + (
        datetime(2026, 11, 20, 23, 59, tzinfo=UTC) - datetime(2026, 10, 20, tzinfo=UTC)
    )


def test_seed_runs_again_and_purge_removes_it(demo: None) -> None:
    before = User.objects.filter(is_demo=True).count()
    seed()
    assert User.objects.filter(is_demo=True).count() == before
    assert Challenge.objects.filter(deadline__gt=timezone.now()).count() == len(load()["challenges"])
    purge()
    assert not User.objects.filter(is_demo=True).exists()


def test_demo_login_lists_and_signs_in_demo_accounts_only(demo: None) -> None:
    User.objects.create_user(email="real@example.com", password="x" * 12, name="Real")
    client = Client()
    accounts = client.get("/api/auth/demo-accounts").json()
    assert "real@example.com" not in [a["email"] for a in accounts]
    assert {"email": "yasmine@demo.pow.example", "name": "Yasmine Ben Ali", "roles": ["engineer"]} in accounts
    refused = client.post(
        "/api/auth/demo-login", data=json.dumps({"email": "real@example.com"}), content_type="application/json"
    )
    assert refused.status_code == 404
    ok = client.post(
        "/api/auth/demo-login", data=json.dumps({"email": "yasmine@demo.pow.example"}), content_type="application/json"
    )
    assert ok.status_code == 200
    assert client.get("/api/auth/me").json()["user"]["email"] == "yasmine@demo.pow.example"


def test_demo_login_is_off_unless_enabled(demo: None) -> None:
    with override_settings(DEMO_LOGIN=False):
        client = Client()
        assert client.get("/api/auth/demo-accounts").status_code == 404
        response = client.post(
            "/api/auth/demo-login",
            data=json.dumps({"email": "yasmine@demo.pow.example"}),
            content_type="application/json",
        )
        assert response.status_code == 404


def test_seed_runs_again_after_demo_work_produced_a_certificate(demo: None) -> None:
    engineer_user = User.objects.get(email="yasmine@demo.pow.example")
    reviewer = User.objects.get(email="rafael@novagrid.example")
    challenge = Challenge.objects.get(title="Optimize a Spring Boot REST API")
    submission = Submission.objects.create(
        challenge=challenge, engineer=engineer_user, status=Submission.Status.ACCEPTED
    )
    Evaluation.objects.create(submission=submission, reviewer=reviewer, scores={}, feedback="ok", decision="accepted")
    Certificate.objects.create(
        submission=submission,
        engineer=engineer_user,
        company=challenge.company,
        challenge=challenge,
        reviewer=reviewer,
        public_id="POW-2026-9001",
        challenge_title=challenge.title,
        summary="s",
        reviewer_name=reviewer.name,
        overall_score=90,
        verification_code="x",
        issued_at=timezone.now(),
    )
    seed()
    assert not Certificate.objects.filter(public_id="POW-2026-9001").exists()
    assert Certificate.objects.count() == len(load()["certificates"])
    assert User.objects.filter(email="yasmine@demo.pow.example").count() == 1


def test_activity_is_seeded_with_working_certificates_and_pipeline(demo: None) -> None:
    data = load()
    assert Submission.objects.count() == len(data["submissions"])
    assert Evaluation.objects.count() == len(data["evaluations"])
    assert PipelineEntry.objects.count() == len(data["recruitment"])
    assert Invitation.objects.filter(status="pending").count() == 1
    certificate = Certificate.objects.get(public_id="POW-2026-0398")
    anonymous = Client().get(f"/api/verify/{certificate.public_id}", {"code": certificate.verification_code}).json()
    assert anonymous["valid"] is True and anonymous["synthetic"] is True
    reviewer = Client()
    reviewer.post(
        "/api/auth/demo-login", data=json.dumps({"email": "rafael@novagrid.example"}), content_type="application/json"
    )
    queue = reviewer.get("/api/reviewer/submissions").json()
    assert {"Mei Lin", "Omar Trabelsi"} & {row["engineer_name"] for row in queue}
    recruiter = Client()
    recruiter.post(
        "/api/auth/demo-login", data=json.dumps({"email": "leila@novagrid.example"}), content_type="application/json"
    )
    stages = {e["engineer_name"]: e["stage"] for e in recruiter.get("/api/recruiter/pipeline").json()}
    assert stages["Lucas Moreau"] == "interview" and stages["Mei Lin"] == "qualified"


def _demo_client(email: str) -> Client:
    client = Client()
    client.post("/api/auth/demo-login", data=json.dumps({"email": email}), content_type="application/json")
    return client


def test_candidate_detail_hides_other_companies_feedback(demo: None) -> None:
    helix = _demo_client("thomas@helixhealth.example")
    entry = next(e for e in helix.get("/api/recruiter/pipeline").json() if e["engineer_name"] == "Yasmine Ben Ali")
    detail = helix.get(f"/api/recruiter/pipeline/{entry['id']}").json()
    lumen_work = next(c for c in detail["contributions"] if c["company_name"] == "Lumen Studio")
    assert lumen_work["feedback"] is None and lumen_work["certificate_id"] == "POW-2026-0412"
    novagrid = _demo_client("leila@novagrid.example")
    lucas = next(e for e in novagrid.get("/api/recruiter/pipeline").json() if e["engineer_name"] == "Lucas Moreau")
    assert lucas["recommended"] is True and lucas["challenge_title"] == "Optimize a Spring Boot REST API"
    own = novagrid.get(f"/api/recruiter/pipeline/{lucas['id']}").json()["contributions"][0]
    assert own["feedback"] and own["percent"] == 93


def test_talent_pool_lists_accepted_engineers_outside_the_pipeline(demo: None) -> None:
    talent = {t["engineer_name"]: t for t in _demo_client("leila@novagrid.example").get("/api/recruiter/talent").json()}
    assert "Lucas Moreau" not in talent
    assert talent["Amina Diallo"]["certificate_companies"] == ["Helix Health Labs"]


def test_recruiter_sees_the_companies_they_recruit_for(demo: None) -> None:
    assert _demo_client("leila@novagrid.example").get("/api/recruiter/companies").json() == [
        {"id": Company.objects.get(legal_name="NovaGrid Systems").pk, "name": "NovaGrid Systems"}
    ]


def test_pending_demo_company_has_a_request_for_the_admin(demo: None) -> None:
    queue = _demo_client("alex@pow.example").get("/api/admin/verification/queue").json()
    orbitly = next(row for row in queue if row["legal_name"] == "Orbitly")
    assert orbitly["status"] == "PENDING_REVIEW" and orbitly["request_id"] is not None


def test_signed_in_user_can_rename_their_account(demo: None) -> None:
    client = _demo_client("yasmine@demo.pow.example")
    body = client.put("/api/auth/me", data=json.dumps({"name": "Yasmine B."}), content_type="application/json").json()
    assert body["user"]["name"] == "Yasmine B."
    assert (
        Client().put("/api/auth/me", data=json.dumps({"name": "X Y"}), content_type="application/json").status_code
        == 401
    )


def test_my_applications_and_portfolio(demo: None) -> None:
    yasmine = _demo_client("yasmine@demo.pow.example")
    apps = yasmine.get("/api/me/applications").json()
    a11y = next(a for a in apps if a["challenge_title"].startswith("Accessibility audit"))
    assert a11y["status"] == "completed" and a11y["submission_status"] == "accepted"
    engineer_id = User.objects.get(email="yasmine@demo.pow.example").pk
    portfolio = _demo_client("leila@novagrid.example").get(f"/api/engineers/{engineer_id}/portfolio").json()
    assert [c["public_id"] for c in portfolio["certificates"]] == ["POW-2026-0412"]
    assert portfolio["accepted_contributions"] == 1 and portfolio["synthetic"] is True
    assert Client().get(f"/api/engineers/{engineer_id}/portfolio").status_code == 401
