import pytest

from accounts.roles import Role, grant
from companies.models import CompanyMembership
from companies.permissions import can_recruit, can_review, membership_role
from core.security import scrub
from moderation.models import AuditLog, FraudFlag
from moderation.services import audit, raise_flag
from tests.factories import CompanyFactory, UserFactory

pytestmark = pytest.mark.django_db


def flag(**overrides: object) -> FraudFlag:
    base: dict[str, object] = {
        "rule": "repeated-complaints",
        "risk": "medium",
        "reason": "3 reports",
        "subject_type": "company",
        "subject_id": 7,
    }
    base.update(overrides)
    return raise_flag(**base)  # type: ignore[arg-type]


def test_raising_the_same_rule_updates_evidence_instead_of_duplicating() -> None:
    first = flag(evidence={"openReports": 3})
    again = flag(risk="high", reason="5 reports", evidence={"openReports": 5})
    assert first.pk == again.pk
    assert FraudFlag.objects.count() == 1
    again.refresh_from_db()
    assert again.risk == "high"
    assert again.evidence == {"openReports": 5}
    assert AuditLog.objects.filter(action="fraud.flag_raised").count() == 1


def test_dismissed_flag_keeps_its_dismissed_status_and_risk() -> None:
    raised = flag(risk="low")
    raised.status = FraudFlag.Status.DISMISSED
    raised.save()
    flag(risk="high", reason="escalated again", evidence={"n": 9})
    raised.refresh_from_db()
    assert raised.status == FraudFlag.Status.DISMISSED
    assert raised.risk == "low"
    assert raised.evidence == {"n": 9}


def test_flags_never_change_account_state() -> None:
    owner = UserFactory()
    flag(subject_user=owner, subject_type="user", subject_id=owner.pk, rule="rapid-evidence-submissions", risk="low")
    owner.refresh_from_db()
    assert owner.is_active


def test_audit_scrubs_secret_keys_recursively() -> None:
    entry = audit(
        "auth.login_failed",
        details={
            "email": "a@b.co",
            "password": "hunter2",
            "nested": {"access_token": "abc", "ok": 1},
            "list": [{"cookie": "c"}],
        },
    )
    assert entry.details == {
        "email": "a@b.co",
        "password": "[redacted]",
        "nested": {"access_token": "[redacted]", "ok": 1},
        "list": [{"cookie": "[redacted]"}],
    }


def test_scrub_leaves_plain_values_untouched() -> None:
    assert scrub({"count": 3, "tags": ["x"]}) == {"count": 3, "tags": ["x"]}


def test_membership_grants_review_only_to_reviewers_of_that_company() -> None:
    company = CompanyFactory()
    other = CompanyFactory(
        owner=UserFactory(),
        website="https://other.example",
        website_domain="other.example",
        email_domain="other.example",
        normalized_name="other",
    )
    reviewer = UserFactory()
    grant(reviewer, Role.REVIEWER)
    CompanyMembership.objects.create(company=company, user=reviewer, role=CompanyMembership.Role.REVIEWER)
    assert can_review(reviewer, company)
    assert not can_review(reviewer, other)


def test_company_owner_or_recruiter_can_recruit_but_reviewer_cannot() -> None:
    company = CompanyFactory()
    recruiter = UserFactory()
    grant(recruiter, Role.RECRUITER)
    CompanyMembership.objects.create(company=company, user=recruiter, role=CompanyMembership.Role.RECRUITER)
    reviewer = UserFactory()
    grant(reviewer, Role.REVIEWER)
    CompanyMembership.objects.create(company=company, user=reviewer, role=CompanyMembership.Role.REVIEWER)

    assert can_recruit(company.owner, company)
    assert can_recruit(recruiter, company)
    assert not can_recruit(reviewer, company)
    assert membership_role(company.owner, company) == "owner"


def test_owner_is_not_a_reviewer_even_with_reviewer_group() -> None:
    company = CompanyFactory()
    grant(company.owner, Role.REVIEWER)
    assert not can_review(company.owner, company)
