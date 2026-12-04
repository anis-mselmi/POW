import json
from datetime import timedelta
from decimal import Decimal
from typing import Any

import pytest
from django.core.management import call_command
from django.test import Client
from django.utils import timezone
from pow_ml.events import EventType

from accounts.roles import Role, grant
from challenges.models import Application, Challenge, SavedChallenge
from companies.models import Company
from events.models import Event
from tests.factories import ChallengeFactory, CompanyFactory, UserFactory, engineer

pytestmark = pytest.mark.django_db


@pytest.fixture
def banks() -> None:
    call_command("seed_quizzes")


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def names(response: Any) -> list[str]:
    return [c["title"] for c in response.json()]


def test_marketplace_requires_sign_in() -> None:
    assert Client().get("/api/challenges").status_code == 401


def test_only_published_challenges_are_listed(banks: None) -> None:
    user = engineer()
    ChallengeFactory(title="Live one")
    ChallengeFactory(title="Hidden draft", status=Challenge.Status.DRAFT)
    ChallengeFactory(title="Hidden archived", status=Challenge.Status.ARCHIVED)
    assert names(as_user(user).get("/api/challenges")) == ["Live one"]


def test_cards_say_whether_the_company_is_verified_and_synthetic(banks: None) -> None:
    user = engineer()
    ChallengeFactory(title="Real")
    synthetic = CompanyFactory(
        owner=UserFactory(email="o@synthetic.invalid", is_synthetic=True), status=Company.Status.VERIFIED
    )
    ChallengeFactory(title="Synthetic", company=synthetic)
    body = {c["title"]: c["company"] for c in as_user(user).get("/api/challenges").json()}
    assert body["Real"]["synthetic"] is False and body["Synthetic"]["synthetic"] is True
    assert body["Real"]["verified"] is False and body["Synthetic"]["verified"] is True


def test_search_matches_title_company_and_technology(banks: None) -> None:
    user = engineer()
    company = CompanyFactory(
        legal_name="Acme Grids",
        website="https://acme.example",
        website_domain="acme.example",
        email_domain="acme.example",
        normalized_name="acme grids",
    )
    ChallengeFactory(title="Telemetry pipeline", company=company)
    ChallengeFactory(
        title="Frontend dashboard", summary="Ops dashboard for support teams.", technologies=["React", "Kafka"]
    )
    client = as_user(user)
    assert names(client.get("/api/challenges", {"q": "telemetry"})) == ["Telemetry pipeline"]
    assert names(client.get("/api/challenges", {"q": "acme"})) == ["Telemetry pipeline"]
    assert names(client.get("/api/challenges", {"q": "kafka"})) == ["Frontend dashboard"]


def test_technology_filter_requires_every_selected_technology(banks: None) -> None:
    user = engineer()
    ChallengeFactory(title="Both", technologies=["Python", "Kafka"])
    ChallengeFactory(title="Only python", technologies=["Python"])
    client = as_user(user)
    assert names(client.get("/api/challenges", {"technologies": "Python,Kafka"})) == ["Both"]


def test_compensation_filters_follow_legacy_rules(banks: None) -> None:
    user = engineer()
    ChallengeFactory(title="Paid 500", compensation_type="paid", compensation_amount=Decimal("500"))
    ChallengeFactory(title="Paid 200", compensation_type="paid", compensation_amount=Decimal("200"))
    ChallengeFactory(title="Unpaid high number", compensation_type="unpaid", compensation_amount=Decimal("900"))
    ChallengeFactory(title="Bounty", compensation_type="bounty", compensation_amount=Decimal("50"))
    client = as_user(user)
    assert sorted(names(client.get("/api/challenges", {"compensation": "gte300"}))) == ["Paid 500"]
    assert sorted(names(client.get("/api/challenges", {"compensation": "paid"}))) == ["Paid 200", "Paid 500"]
    assert names(client.get("/api/challenges", {"compensation": "bounty"})) == ["Bounty"]


def test_hiring_only_and_saved_only(banks: None) -> None:
    user = engineer()
    hiring = ChallengeFactory(title="Hiring", recruitment_opportunity=True)
    saved = ChallengeFactory(title="Saved")
    ChallengeFactory(title="Other")
    SavedChallenge.objects.create(challenge=saved, user=user)
    client = as_user(user)
    assert names(client.get("/api/challenges", {"hiring_only": "true"})) == [hiring.title]
    assert names(client.get("/api/challenges", {"saved_only": "true"})) == ["Saved"]


def test_sort_by_deadline_and_compensation(banks: None) -> None:
    user = engineer()
    ChallengeFactory(title="Late", deadline=timezone.now() + timedelta(days=60), compensation_amount=Decimal("100"))
    ChallengeFactory(title="Soon", deadline=timezone.now() + timedelta(days=2), compensation_amount=Decimal("900"))
    client = as_user(user)
    assert names(client.get("/api/challenges", {"sort": "deadline"})) == ["Soon", "Late"]
    assert names(client.get("/api/challenges", {"sort": "compensation"})) == ["Soon", "Late"]


def test_unknown_filter_values_are_rejected(banks: None) -> None:
    user = engineer()
    client = as_user(user)
    assert client.get("/api/challenges", {"difficulty": "guru"}).status_code == 400
    assert client.get("/api/challenges", {"sort": "match"}).status_code == 400


def test_draft_is_hidden_from_engineers_but_visible_to_owner(banks: None) -> None:
    draft = ChallengeFactory(status=Challenge.Status.DRAFT)
    assert as_user(engineer()).get(f"/api/challenges/{draft.pk}").status_code == 404
    assert as_user(draft.company.owner).get(f"/api/challenges/{draft.pk}").status_code == 200


def test_detail_shows_engineer_state_and_logs_view(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    body = as_user(user).get(f"/api/challenges/{challenge.pk}").json()
    assert body["my_state"]["stage"] == "not-applied"
    assert body["my_state"]["can_apply"] is True
    assert body["quiz"]["question_count"] > 0
    assert "correct" not in json.dumps(body)
    event = Event.objects.get(type=EventType.CHALLENGE_VIEWED.value)
    assert event.actor_id == str(user.pk)
    assert event.entity_id == str(challenge.pk)


def test_company_user_sees_no_engineer_state(banks: None) -> None:
    challenge = ChallengeFactory()
    body = as_user(challenge.company.owner).get(f"/api/challenges/{challenge.pk}").json()
    assert body["my_state"] is None
    assert body["can_edit"] is True
    assert as_user(engineer()).get(f"/api/challenges/{challenge.pk}").json()["can_edit"] is False


def test_save_toggles_and_logs_event(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    client = as_user(user)
    assert (
        client.put(
            f"/api/challenges/{challenge.pk}/saved", data=json.dumps({"saved": True}), content_type="application/json"
        ).json()["saved"]
        is True
    )
    assert client.get("/api/challenges/saved").json()["ids"] == [challenge.pk]
    client.put(
        f"/api/challenges/{challenge.pk}/saved", data=json.dumps({"saved": False}), content_type="application/json"
    )
    assert client.get("/api/challenges/saved").json()["ids"] == []
    assert Event.objects.filter(type=EventType.CHALLENGE_SAVED.value).count() == 2


def test_apply_creates_application_and_logs_event(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    response = as_user(user).post(
        f"/api/challenges/{challenge.pk}/apply",
        data=json.dumps({"motivation": "I built similar systems."}),
        content_type="application/json",
    )
    assert response.status_code == 200
    assert response.json() == {"challenge_id": challenge.pk, "status": "applied"}
    assert Application.objects.filter(challenge=challenge, engineer=user).exists()
    assert Event.objects.filter(type=EventType.APPLIED.value, actor_id=str(user.pk)).exists()


def test_second_application_is_a_conflict(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    client = as_user(user)
    client.post(f"/api/challenges/{challenge.pk}/apply", data=json.dumps({}), content_type="application/json")
    again = client.post(f"/api/challenges/{challenge.pk}/apply", data=json.dumps({}), content_type="application/json")
    assert again.status_code == 409
    assert again.json()["error"] == "already_applied"


def test_company_users_cannot_apply(banks: None) -> None:
    challenge = ChallengeFactory()
    response = as_user(challenge.company.owner).post(
        f"/api/challenges/{challenge.pk}/apply", data=json.dumps({}), content_type="application/json"
    )
    assert response.status_code == 403


def test_closed_challenge_rejects_applications(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory(deadline=timezone.now() - timedelta(days=1))
    response = as_user(user).post(
        f"/api/challenges/{challenge.pk}/apply", data=json.dumps({}), content_type="application/json"
    )
    assert response.status_code == 409
    assert response.json()["error"] == "closed"


def test_applied_engineer_state_allows_quiz(banks: None) -> None:
    user = engineer()
    challenge = ChallengeFactory()
    client = as_user(user)
    client.post(f"/api/challenges/{challenge.pk}/apply", data=json.dumps({}), content_type="application/json")
    state = client.get(f"/api/challenges/{challenge.pk}").json()["my_state"]
    assert state["stage"] == "applied"
    assert state["application_status"] == "applied"
    assert state["can_take_quiz"] is True
    assert state["attempts_remaining"] == 3
    assert state["best_score"] is None and state["retake_reason"] is None


def test_applicant_count_reflects_applications(banks: None) -> None:
    challenge = ChallengeFactory()
    grant(UserFactory(), Role.ENGINEER)
    Application.objects.create(challenge=challenge, engineer=engineer())
    assert as_user(engineer()).get(f"/api/challenges/{challenge.pk}").json()["applicants"] == 1
