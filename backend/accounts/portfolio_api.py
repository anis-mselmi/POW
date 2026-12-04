"""An engineer's own applications and the portfolio other signed-in users can view."""

from datetime import datetime

from django.http import HttpRequest
from ninja import Router, Schema

from accounts.models import User
from accounts.permissions import current_user
from ai.models import SkillLevel
from certificates.models import Certificate
from challenges.models import Application
from core.errors import not_found
from submissions.models import Submission

applications_router = Router(tags=["engineer"])
portfolio_router = Router(tags=["engineer"])


class MyApplicationOut(Schema):
    challenge_id: int
    challenge_title: str
    company_name: str
    status: str
    applied_at: datetime
    submission_status: str | None


@applications_router.get("/applications", response=list[MyApplicationOut], summary="Your applications, newest first")
def my_applications(request: HttpRequest) -> list[MyApplicationOut]:
    user = current_user(request)
    submissions = dict(Submission.objects.filter(engineer=user).values_list("challenge_id", "status"))
    rows = Application.objects.filter(engineer=user).select_related("challenge__company").order_by("-applied_at")
    return [
        MyApplicationOut(
            challenge_id=a.challenge_id,
            challenge_title=a.challenge.title,
            company_name=a.challenge.company.legal_name,
            status=a.status,
            applied_at=a.applied_at,
            submission_status=submissions.get(a.challenge_id),
        )
        for a in rows
    ]


class PortfolioSkillOut(Schema):
    skill: str
    level: float


class PortfolioCertificateOut(Schema):
    public_id: str
    challenge_title: str
    company_name: str
    overall_score: int
    technologies: list[str]
    issued_at: datetime


class PortfolioOut(Schema):
    engineer_id: int
    name: str
    headline: str
    specialization: str
    synthetic: bool
    accepted_contributions: int
    skills: list[PortfolioSkillOut]
    certificates: list[PortfolioCertificateOut]


@portfolio_router.get("/{engineer_id}/portfolio", response=PortfolioOut, summary="Verified work of an engineer")
def portfolio(request: HttpRequest, engineer_id: int) -> PortfolioOut:
    """Only verified facts: accepted contributions, issued certificates and quiz-measured skill levels."""
    current_user(request)
    engineer = (
        User.objects.filter(pk=engineer_id, engineer_profile__isnull=False).select_related("engineer_profile").first()
    )
    if engineer is None:
        raise not_found("Engineer not found")
    profile = engineer.engineer_profile
    certificates = Certificate.objects.filter(engineer=engineer, status=Certificate.Status.VALID).select_related(
        "company"
    )
    return PortfolioOut(
        engineer_id=engineer.pk,
        name=engineer.name,
        headline=profile.headline,
        specialization=profile.specialization,
        synthetic=engineer.is_synthetic,
        accepted_contributions=Submission.objects.filter(engineer=engineer, status=Submission.Status.ACCEPTED).count(),
        skills=[PortfolioSkillOut(skill=s.skill, level=s.level) for s in SkillLevel.objects.filter(user=engineer)],
        certificates=[
            PortfolioCertificateOut(
                public_id=c.public_id,
                challenge_title=c.challenge_title,
                company_name=c.company.legal_name,
                overall_score=c.overall_score,
                technologies=list(c.technologies),
                issued_at=c.issued_at,
            )
            for c in certificates
        ],
    )
