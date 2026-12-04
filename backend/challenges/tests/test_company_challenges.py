import json
from datetime import timedelta
from typing import Any

import pytest
from django.core.management import call_command
from django.test import Client
from django.utils import timezone

from accounts.roles import Role, grant
from challenges.models import Application, Challenge, Milestone
from quizzes.models import QuizBank
from submissions.models import Submission
from tests.factories import ChallengeFactory, CompanyFactory, UserFactory, engineer

pytestmark = pytest.mark.django_db


@pytest.fixture
def banks() -> None:
    call_command("seed_quizzes")


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def body(**overrides: object) -> dict[str, Any]:
    base: dict[str, Any] = {
        "title": "Grid alerts service",
        "summary": "Build an alerting service for grid telemetry.",
        "description": "Scoped challenge with a clear brief and evaluation.",
        "field": "Backend",
        "category": "paid",
        "difficulty": "intermediate",
        "technologies": ["Python", "PostgreSQL"],
        "estimated_hours": 20,
        "max_effort_hours": 24,
        "compensation_type": "paid",
        "compensation_amount": "500.00",
        "compensation_currency": "EUR",
        "deadline": (timezone.now() + timedelta(days=30)).isoformat(),
        "quiz_id": "quiz-java",
        "requirements": ["Python 3.12"],
        "evaluation_criteria": ["Correctness"],
        "submission_instructions": ["Open a PR"],
        "milestones": ["Ingest", "Alert"],
        "reference_repo": "",
        "reference_figma": "",
        "recruitment_opportunity": False,
        "publish": False,
    }
    base.update(overrides)
    return base


def post(client: Client, path: str, payload: dict[str, Any], method: str = "post") -> Any:
    send = client.post if method == "post" else client.put
    return send(path, data=json.dumps(payload), content_type="application/json")


def test_engineers_cannot_manage_challenges(banks: None) -> None:
    response = post(as_user(engineer()), "/api/company/challenges", body())
    assert response.status_code == 403


def test_company_without_profile_is_asked_to_save_it(banks: None) -> None:
    user = UserFactory()
    grant(user, Role.COMPANY)
    response = post(as_user(user), "/api/company/challenges", body())
    assert response.status_code == 400
    assert response.json()["error"] == "company_required"


def test_create_as_draft_keeps_milestone_order(banks: None) -> None:
    company = CompanyFactory()
    response = post(as_user(company.owner), "/api/company/challenges", body())
    assert response.status_code == 200
    created = response.json()
    assert created["status"] == "draft"
    assert [m["title"] for m in created["milestones"]] == ["Ingest", "Alert"]
    assert Milestone.objects.filter(challenge_id=created["id"]).count() == 2


def test_create_with_publish_flag_publishes(banks: None) -> None:
    company = CompanyFactory()
    response = post(as_user(company.owner), "/api/company/challenges", body(publish=True))
    assert response.json()["status"] == "published"


def test_naive_deadline_is_rejected(banks: None) -> None:
    company = CompanyFactory()
    response = post(as_user(company.owner), "/api/company/challenges", body(deadline="2031-01-01T10:00:00"))
    assert response.status_code == 400
    assert "timezone" in response.json()["message"]


def test_unknown_quiz_is_rejected(banks: None) -> None:
    company = CompanyFactory()
    response = post(as_user(company.owner), "/api/company/challenges", body(quiz_id="quiz-cobol"))
    assert response.status_code == 400
    assert response.json()["message"] == "Select a qualification quiz."


def test_owner_cannot_edit_another_companys_challenge(banks: None) -> None:
    mine = CompanyFactory()
    theirs = ChallengeFactory()
    response = post(as_user(mine.owner), f"/api/company/challenges/{theirs.pk}", body(), method="put")
    assert response.status_code == 404


def test_edit_keeps_published_status_when_not_publishing(banks: None) -> None:
    challenge = ChallengeFactory(title="Old title")
    response = post(
        as_user(challenge.company.owner),
        f"/api/company/challenges/{challenge.pk}",
        body(title="New title"),
        method="put",
    )
    assert response.status_code == 200
    challenge.refresh_from_db()
    assert challenge.title == "New title"
    assert challenge.status == Challenge.Status.PUBLISHED


def test_archive_then_restore_returns_to_draft(banks: None) -> None:
    challenge = ChallengeFactory()
    client = as_user(challenge.company.owner)
    assert client.post(f"/api/company/challenges/{challenge.pk}/archive").json()["status"] == "archived"
    assert client.post(f"/api/company/challenges/{challenge.pk}/restore").json()["status"] == "draft"


def test_publish_moves_draft_to_marketplace(banks: None) -> None:
    challenge = ChallengeFactory(status=Challenge.Status.DRAFT)
    client = as_user(challenge.company.owner)
    client.post(f"/api/company/challenges/{challenge.pk}/publish")
    challenge.refresh_from_db()
    assert challenge.status == Challenge.Status.PUBLISHED


def test_owner_lists_own_challenges_including_drafts(banks: None) -> None:
    owner_company = CompanyFactory()
    ChallengeFactory(company=owner_company, status=Challenge.Status.DRAFT, title="Mine draft")
    ChallengeFactory(title="Someone else's")
    titles = [c["title"] for c in as_user(owner_company.owner).get("/api/company/challenges").json()]
    assert titles == ["Mine draft"]


def test_quiz_bank_exists_for_default_quiz(banks: None) -> None:
    assert QuizBank.objects.filter(pk="quiz-java").exists()


def test_own_list_and_overview_count_applications_and_submissions(banks: None) -> None:
    challenge = ChallengeFactory()
    owner = challenge.company.owner
    applicant = engineer()
    Application.objects.create(challenge=challenge, engineer=applicant)
    Submission.objects.create(challenge=challenge, engineer=applicant, status=Submission.Status.SUBMITTED)
    client = as_user(owner)
    row = client.get("/api/company/challenges").json()[0]
    assert (row["applicants"], row["submissions"], row["difficulty"]) == (1, 1, challenge.difficulty)
    overview = client.get("/api/company/overview").json()
    assert overview["published"] == 1 and overview["review_queue"] == 1 and overview["pending_qualification"] == 1
    assert [s["value"] for s in overview["funnel"]] == [1, 0, 1, 0, 0]
    assert overview["activity"][0]["engineer_name"] == applicant.name
    assert as_user(engineer()).get("/api/company/overview").status_code == 403


def test_quiz_banks_are_listed_for_the_challenge_form(banks: None) -> None:
    banks_out = as_user(engineer()).get("/api/quizzes").json()
    assert {"id": "quiz-react", "topic": "React"}.items() <= next(
        b for b in banks_out if b["id"] == "quiz-react"
    ).items()
    assert all(b["question_count"] > 0 for b in banks_out)


def test_public_company_profile_shows_about_and_open_challenges_only(banks: None) -> None:
    challenge = ChallengeFactory(title="Open one")
    ChallengeFactory(title="Draft one", company=challenge.company, status=Challenge.Status.DRAFT)
    owner_client = as_user(challenge.company.owner)
    about = {
        "industry": "Energy software",
        "size_label": "120-250",
        "description": "Grid monitoring.",
        "founded_year": 2017,
    }
    assert post(owner_client, "/api/company/about", about, method="put").status_code == 200
    profile = as_user(engineer()).get(f"/api/companies/{challenge.company_id}").json()
    assert profile["industry"] == "Energy software" and profile["founded_year"] == 2017
    assert [c["title"] for c in profile["challenges"]] == ["Open one"]
    assert profile["synthetic"] is False
    assert (
        as_user(engineer())
        .put("/api/company/about", data=json.dumps(about), content_type="application/json")
        .status_code
        == 403
    )
