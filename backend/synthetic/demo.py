"""Demo mode: the fictional people, companies and challenges of the old browser seed, written to the database.

Every demo account is synthetic (excluded from real-data counters and exports) and flagged `is_demo`. Fixture dates
are moved so the fixture's reference day becomes today, which keeps deadlines open.
"""

import json
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from accounts.models import EngineerProfile, User
from accounts.roles import Role, ensure_groups, grant
from challenges.models import Challenge, Milestone, SavedChallenge
from companies.models import Company, CompanyMembership
from events.models import Event
from quizzes.models import QuizBank

from .purge import delete_users

FIXTURE = Path(__file__).parent / "fixtures" / "demo.json"
REFERENCE_DAY = datetime(2026, 10, 20, tzinfo=UTC)
DEMO_HOURS = {"open-to-work": 20, "freelance": 15, "internship": 25, "not-available": 0}
COMPANY_STATUS = {
    "verified": Company.Status.VERIFIED,
    "pending": Company.Status.PENDING_REVIEW,
    "unverified": Company.Status.UNVERIFIED,
}
MEMBER_ROLE = {"reviewer": CompanyMembership.Role.REVIEWER, "recruiter": CompanyMembership.Role.RECRUITER}


@dataclass
class DemoRefs:
    """Fixture ids mapped to the rows created for them."""

    users: dict[str, User] = field(default_factory=dict)
    engineers: dict[str, User] = field(default_factory=dict)
    companies: dict[str, Company] = field(default_factory=dict)
    challenges: dict[str, Challenge] = field(default_factory=dict)


def load() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))
    return data


def shift(value: str, offset: timedelta) -> datetime:
    parsed = parse_datetime(value)
    if parsed is None:
        raise ValueError(f"Bad fixture date: {value}")
    return parsed + offset


def reset() -> int:
    """Delete every demo account and what it owns. Returns the number of demo users removed."""
    demo = User.objects.filter(is_demo=True)
    count = demo.count()
    Event.objects.filter(actor_id__in=[str(pk) for pk in demo.values_list("pk", flat=True)]).delete()
    delete_users(demo)
    return count


@transaction.atomic
def seed(now: datetime | None = None) -> DemoRefs:
    """Recreate the demo world. Safe to run again: the previous demo rows are removed first."""
    data = load()
    offset = (now or timezone.now()) - REFERENCE_DAY
    ensure_groups()
    reset()
    refs = DemoRefs()
    _users(data, refs)
    _companies(data, refs)
    _engineers(data, refs)
    _challenges(data, refs, offset)
    _saved(data, refs)
    return refs


def _demo_user(email: str, name: str) -> User:
    return User.objects.create(
        email=email.lower(), name=name, is_synthetic=True, is_demo=True, password=make_password(None)
    )


def _users(data: dict[str, Any], refs: DemoRefs) -> None:
    for row in data["users"]:
        user = _demo_user(row["email"], row["name"])
        grant(user, Role(row["role"]))
        if row["role"] == "admin":
            user.is_staff = True
            user.save(update_fields=["is_staff"])
        refs.users[row["id"]] = user


def _companies(data: dict[str, Any], refs: DemoRefs) -> None:
    owners = {u["companyId"]: refs.users[u["id"]] for u in data["users"] if u["role"] == "company"}
    for row in data["companies"]:
        domain = row["website"].removeprefix("https://").removeprefix("http://").strip("/")
        owner = owners.get(row["id"])
        if owner is None:
            owner = _demo_user(f"team@{domain}", f"{row['name']} team")
            grant(owner, Role.COMPANY)
        status = COMPANY_STATUS[row["verification"]]
        refs.companies[row["id"]] = Company.objects.create(
            owner=owner,
            legal_name=row["name"],
            normalized_name=row["name"].lower(),
            country="TN" if "Tunis" in row["location"] else "FR",
            website=row["website"],
            website_domain=domain,
            email_domain=domain,
            address=row["location"],
            representative_name=owner.name,
            representative_role="Founder",
            status=status,
            verified_at=timezone.now() if status == Company.Status.VERIFIED else None,
            industry=row["industry"],
            size_label=row["size"],
            description=row["description"],
            founded_year=row["founded"],
        )
    for row in data["users"]:
        if row["role"] in MEMBER_ROLE:
            CompanyMembership.objects.create(
                company=refs.companies[row["companyId"]], user=refs.users[row["id"]], role=MEMBER_ROLE[row["role"]]
            )


def _engineers(data: dict[str, Any], refs: DemoRefs) -> None:
    for row in data["engineers"]:
        user = refs.users[row["userId"]]
        EngineerProfile.objects.create(
            user=user,
            headline=row["headline"],
            specialization=row["specialization"],
            availability=row["availability"],
            availability_hours_per_week=DEMO_HOURS[row["availability"]],
            preferred_difficulty=row["preferredDifficulty"],
            interests=row["interests"],
        )
        refs.engineers[row["id"]] = user


def _challenges(data: dict[str, Any], refs: DemoRefs, offset: timedelta) -> None:
    banks = {b.pk: b for b in QuizBank.objects.all()}
    for row in data["challenges"]:
        company = refs.companies[row["companyId"]]
        compensation = row["compensation"]
        challenge = Challenge.objects.create(
            company=company,
            created_by=company.owner,
            title=row["title"],
            summary=row["summary"],
            description=row["description"],
            field=row["field"],
            category=row["category"],
            difficulty=row["difficulty"],
            technologies=row["technologies"],
            estimated_hours=row["estimatedHours"],
            max_effort_hours=row["maxEffortHours"],
            compensation_type=compensation["type"],
            compensation_amount=Decimal(str(compensation.get("amount", 0))),
            compensation_currency=compensation.get("currency", "EUR"),
            deadline=shift(row["deadline"], offset),
            quiz=banks[row["quizId"]],
            requirements=row["requirements"],
            evaluation_criteria=row["evaluationCriteria"],
            submission_instructions=row["submissionInstructions"],
            reference_repo=row.get("referenceRepo", ""),
            reference_figma=row.get("referenceFigma", ""),
            recruitment_opportunity=row.get("recruitmentOpportunity", False),
            status=row["status"],
        )
        Milestone.objects.bulk_create(
            Milestone(challenge=challenge, position=i, title=title) for i, title in enumerate(row["milestones"])
        )
        refs.challenges[row["id"]] = challenge


def _saved(data: dict[str, Any], refs: DemoRefs) -> None:
    SavedChallenge.objects.bulk_create(
        SavedChallenge(user=refs.users[user_id], challenge=refs.challenges[challenge_id])
        for user_id, challenge_ids in data["saved"].items()
        for challenge_id in challenge_ids
    )
