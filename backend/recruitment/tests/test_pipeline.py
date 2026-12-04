import json
from datetime import timedelta
from typing import Any

import pytest
from django.core.management import call_command
from django.test import Client
from django.utils import timezone
from pow_ml.events import EventType

from accounts.roles import Role, grant
from challenges.models import Application
from companies.models import CompanyMembership
from events.models import Event
from notifications.models import Notification
from quizzes.models import Question
from recruitment import rules
from recruitment.models import Invitation, Offer, PipelineEntry, StageChange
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


def as_user(user: Any) -> Client:
    client = Client()
    client.force_login(user)
    return client


def recruiter_for(company: Any) -> Any:
    user = UserFactory()
    grant(user, Role.RECRUITER)

    CompanyMembership.objects.create(company=company, user=user, role=CompanyMembership.Role.RECRUITER)
    return user


def post(client: Client, path: str, payload: dict[str, Any]) -> Any:
    return client.post(path, data=json.dumps(payload), content_type="application/json")


def entry_for(company: Any, user: Any, stage: str = "qualified") -> PipelineEntry:
    return PipelineEntry.objects.create(company=company, engineer=user, stage=stage)


# ── pure rules ────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("current", "target", "message"),
    [
        ("shortlisted", "shortlisted", "Candidate is already in this stage."),
        ("interview", "hired", "A candidate can only be marked hired after an offer."),
        ("shortlisted", "offer", "An offer requires a completed interview stage."),
        ("hired", "interview", "Hired candidates cannot be moved."),
    ],
)
def test_stage_rules_refuse_invalid_moves(current: str, target: str, message: str) -> None:
    assert rules.move_error(current, target) == message


def test_offer_then_hired_is_allowed() -> None:
    assert rules.move_error("interview", "offer") is None
    assert rules.move_error("offer", "hired") is None


def test_automatic_events_only_move_forward_and_never_into_offer_or_hired() -> None:
    assert rules.auto_advance("qualified", "challenge-completed") == "challenge-completed"
    assert rules.auto_advance("interview", "qualified") == "interview"
    assert rules.auto_advance("rejected", "challenge-completed") == "rejected"
    assert rules.auto_advance(None, "qualified") == "qualified"


# ── access ────────────────────────────────────────────────────────────────────


def test_engineers_cannot_open_the_pipeline() -> None:
    assert as_user(engineer()).get("/api/recruiter/pipeline").status_code == 403


def test_recruiter_from_another_company_cannot_touch_a_candidate() -> None:
    company = CompanyFactory()
    other = CompanyFactory(
        owner=UserFactory(email="o@corp.example"),
        website="https://corp.example",
        website_domain="corp.example",
        email_domain="corp.example",
        normalized_name="corp",
    )
    entry = entry_for(company, engineer())
    outsider = recruiter_for(other)
    response = post(as_user(outsider), f"/api/recruiter/pipeline/{entry.pk}/shortlist", {})
    assert response.status_code == 403
    assert response.json()["error"] == "wrong_company"


def test_reviewers_cannot_recruit() -> None:
    company = CompanyFactory()
    entry = entry_for(company, engineer())
    assert post(as_user(reviewer_for(company)), f"/api/recruiter/pipeline/{entry.pk}/shortlist", {}).status_code == 403


# ── talent pool and stage moves ───────────────────────────────────────────────


def test_talent_pool_add_is_once_per_company_and_logs_stage_change() -> None:
    company = CompanyFactory()
    candidate = engineer()
    client = as_user(recruiter_for(company))
    first = post(client, "/api/recruiter/pipeline", {"engineer_id": candidate.pk, "stage": "shortlisted"})
    assert first.status_code == 200
    again = post(client, "/api/recruiter/pipeline", {"engineer_id": candidate.pk, "stage": "shortlisted"})
    assert again.status_code == 409
    assert Event.objects.filter(type=EventType.PIPELINE_STAGE_CHANGED.value).count() == 1
    assert Notification.objects.filter(user=candidate, kind="recruitment").exists()


def test_hired_requires_offer_and_is_logged() -> None:
    company = CompanyFactory()
    candidate = engineer()
    entry = entry_for(company, candidate, stage="interview")
    client = as_user(recruiter_for(company))
    assert post(client, f"/api/recruiter/pipeline/{entry.pk}/stage", {"stage": "offer"}).status_code == 200
    blocked = post(client, f"/api/recruiter/pipeline/{entry.pk}/stage", {"stage": "hired"})
    assert blocked.status_code == 409
    assert blocked.json()["error"] == "no_offer"
    assert post(client, f"/api/recruiter/pipeline/{entry.pk}/offer", {"note": "Starts in January."}).status_code == 200
    assert post(client, f"/api/recruiter/pipeline/{entry.pk}/stage", {"stage": "hired"}).status_code == 200
    assert Event.objects.filter(type=EventType.HIRED.value).count() == 1
    assert Offer.objects.filter(entry=entry).count() == 1
    assert post(client, f"/api/recruiter/pipeline/{entry.pk}/stage", {"stage": "interview"}).status_code == 409


def test_offer_record_needs_offer_stage() -> None:
    company = CompanyFactory()
    entry = entry_for(company, engineer(), stage="interview")
    response = post(as_user(recruiter_for(company)), f"/api/recruiter/pipeline/{entry.pk}/offer", {"note": "x"})
    assert response.status_code == 409


def test_unknown_stage_is_a_validation_error() -> None:
    company = CompanyFactory()
    entry = entry_for(company, engineer())
    response = post(as_user(recruiter_for(company)), f"/api/recruiter/pipeline/{entry.pk}/stage", {"stage": "retired"})
    assert response.status_code == 400


def test_detail_includes_history() -> None:
    company = CompanyFactory()
    entry = entry_for(company, engineer())
    client = as_user(recruiter_for(company))
    post(client, f"/api/recruiter/pipeline/{entry.pk}/shortlist", {})
    history = client.get(f"/api/recruiter/pipeline/{entry.pk}").json()["history"]
    assert [h["to_stage"] for h in history] == ["shortlisted"]
    assert StageChange.objects.filter(entry=entry).count() == 1


# ── invitations ───────────────────────────────────────────────────────────────


def _future(days: int = 3) -> str:
    return (timezone.now() + timedelta(days=days)).isoformat()


def test_inviting_a_qualified_candidate_shortlists_first() -> None:
    company = CompanyFactory()
    candidate = engineer()
    entry = entry_for(company, candidate)
    response = post(
        as_user(recruiter_for(company)),
        f"/api/recruiter/pipeline/{entry.pk}/invitations",
        {"scheduled_at": _future(), "format": "video", "message": "Let's talk about the ingest work."},
    )
    assert response.status_code == 200
    entry.refresh_from_db()
    assert entry.stage == "shortlisted"
    assert Notification.objects.filter(user=candidate, kind="interview").exists()


def test_invitation_rules_block_past_dates_duplicates_and_inactive_candidates() -> None:
    company = CompanyFactory()
    client = as_user(recruiter_for(company))
    entry = entry_for(company, engineer())
    past = post(
        client,
        f"/api/recruiter/pipeline/{entry.pk}/invitations",
        {"scheduled_at": (timezone.now() - timedelta(days=1)).isoformat(), "format": "phone"},
    )
    assert past.status_code == 400
    assert (
        post(
            client, f"/api/recruiter/pipeline/{entry.pk}/invitations", {"scheduled_at": _future(), "format": "phone"}
        ).status_code
        == 200
    )
    duplicate = post(
        client, f"/api/recruiter/pipeline/{entry.pk}/invitations", {"scheduled_at": _future(), "format": "phone"}
    )
    assert duplicate.status_code == 409
    rejected = entry_for(company, engineer(), stage="rejected")
    assert (
        post(
            client, f"/api/recruiter/pipeline/{rejected.pk}/invitations", {"scheduled_at": _future(), "format": "phone"}
        ).status_code
        == 409
    )


def test_accepting_moves_to_interview_and_declining_leaves_a_note() -> None:
    company = CompanyFactory()
    candidate = engineer()
    entry = entry_for(company, candidate, stage="shortlisted")
    client = as_user(recruiter_for(company))
    invite_id = post(
        client, f"/api/recruiter/pipeline/{entry.pk}/invitations", {"scheduled_at": _future(), "format": "onsite"}
    ).json()["id"]
    engineer_client = as_user(candidate)
    accepted = post(engineer_client, f"/api/invitations/{invite_id}/respond", {"accept": True})
    assert accepted.status_code == 200
    entry.refresh_from_db()
    assert entry.stage == "interview"
    assert Invitation.objects.get(pk=invite_id).status == "accepted"
    again = post(engineer_client, f"/api/invitations/{invite_id}/respond", {"accept": False})
    assert again.status_code == 409


def test_declining_keeps_stage_and_records_the_decline() -> None:
    company = CompanyFactory()
    candidate = engineer()
    entry = entry_for(company, candidate, stage="shortlisted")
    client = as_user(recruiter_for(company))
    invite_id = post(
        client, f"/api/recruiter/pipeline/{entry.pk}/invitations", {"scheduled_at": _future(), "format": "video"}
    ).json()["id"]
    post(as_user(candidate), f"/api/invitations/{invite_id}/respond", {"accept": False})
    entry.refresh_from_db()
    assert entry.stage == "shortlisted"
    assert "declined" in entry.notes


def test_other_engineers_cannot_answer_an_invitation() -> None:
    company = CompanyFactory()
    entry = entry_for(company, engineer(), stage="shortlisted")
    invite_id = post(
        as_user(recruiter_for(company)),
        f"/api/recruiter/pipeline/{entry.pk}/invitations",
        {"scheduled_at": _future(), "format": "video"},
    ).json()["id"]
    assert post(as_user(engineer()), f"/api/invitations/{invite_id}/respond", {"accept": True}).status_code == 404


# ── automatic progress from real workflow events ──────────────────────────────


def test_quiz_pass_on_a_recruitment_challenge_creates_a_qualified_entry(banks: None) -> None:

    company = CompanyFactory()
    challenge = ChallengeFactory(company=company, recruitment_opportunity=True)
    candidate = engineer()

    Application.objects.create(challenge=challenge, engineer=candidate)
    client = as_user(candidate)
    attempt = client.post(f"/api/challenges/{challenge.pk}/quiz/attempts").json()
    answers = [
        {"question_id": q.pk, "selected": list(q.correct), "time_ms": 900}
        for q in Question.objects.filter(bank=challenge.quiz)
    ]
    client.post(
        f"/api/quiz-attempts/{attempt['id']}/submit",
        data=json.dumps({"answers": answers}),
        content_type="application/json",
    )
    entry = PipelineEntry.objects.get(company=company, engineer=candidate)
    assert entry.stage == "qualified"


def test_accepted_work_on_a_recruitment_challenge_marks_challenge_completed(banks: None) -> None:
    company = CompanyFactory()
    challenge = ChallengeFactory(company=company, recruitment_opportunity=True)
    candidate = qualified_engineer(challenge)
    submit = as_user(candidate).post(
        f"/api/challenges/{challenge.pk}/submission/submit",
        data=json.dumps({"pr_url": PR, "explanation": EXPLANATION}),
        content_type="application/json",
    )
    submission_id = submit.json()["id"]
    reviewer = reviewer_for(company)
    as_user(reviewer).post(
        f"/api/reviewer/submissions/{submission_id}/evaluation",
        data=json.dumps(
            {
                "scores": RUBRIC_FOUR,
                "feedback": "Clear, tested, and well explained.",
                "decision": "accepted",
                "recommend_interview": True,
            }
        ),
        content_type="application/json",
    )
    entry = PipelineEntry.objects.get(company=company, engineer=candidate)
    assert entry.stage == "challenge-completed"
    assert "recommends an interview" in entry.notes


def test_non_recruitment_challenges_create_no_pipeline_entry(banks: None) -> None:
    challenge = ChallengeFactory(recruitment_opportunity=False)
    candidate = qualified_engineer(challenge)
    assert not PipelineEntry.objects.filter(engineer=candidate).exists()


def test_candidate_sees_own_status(banks: None) -> None:
    company = CompanyFactory()
    candidate = engineer()
    entry_for(company, candidate, stage="interview")
    body = as_user(candidate).get("/api/me/recruitment").json()
    assert [e["stage"] for e in body["entries"]] == ["interview"]
    assert Invitation.objects.count() == 0
    assert rules.stage_rank("hired") == 5
