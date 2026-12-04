from datetime import timedelta
from decimal import Decimal

import factory
from django.utils import timezone

from accounts.models import User
from accounts.roles import Role, grant
from challenges.models import Application, Challenge
from companies.checks import normalize_name
from companies.models import Company, CompanyMembership
from quizzes.models import QuizAttempt, QuizBank


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User

    email = factory.Sequence(lambda n: f"person{n}@example.com")
    name = factory.Sequence(lambda n: f"Person {n}")
    email_verified_at = factory.LazyFunction(timezone.now)

    @classmethod
    def _create(cls, model_class: type[User], *args: object, **kwargs: object) -> User:
        return User.objects.create_user(
            email=str(kwargs.pop("email")),
            name=str(kwargs.pop("name")),
            password="a-long-test-password",
            **kwargs,
        )


class CompanyFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Company
        skip_postgeneration_save = True

    owner = factory.SubFactory(UserFactory, email=factory.Sequence(lambda n: f"owner{n}@orbitly.io"))
    legal_name = "Orbitly SARL"
    normalized_name = factory.LazyAttribute(lambda o: normalize_name(o.legal_name))
    country = "TN"
    registration_number = ""
    website = "https://orbitly.io"
    website_domain = "orbitly.io"
    email_domain = "orbitly.io"
    address = "12 Rue de la Paix, Tunis"
    representative_name = "Nadia Karimi"
    representative_role = "CTO"
    status = Company.Status.UNVERIFIED

    @factory.post_generation
    def grant_company_role(obj: Company, create: bool, extracted: object, **kwargs: object) -> None:
        if create:
            grant(obj.owner, Role.COMPANY)


class ChallengeFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Challenge
        skip_postgeneration_save = True

    company = factory.SubFactory(CompanyFactory)
    created_by = factory.SelfAttribute("company.owner")
    title = factory.Sequence(lambda n: f"Grid alerts service {n}")
    summary = "Build an alerting service for grid telemetry."
    description = "Detailed description of the scoped challenge for tests."
    field = "Backend"
    category = "paid"
    difficulty = "intermediate"
    technologies = factory.LazyFunction(lambda: ["Python", "PostgreSQL"])
    estimated_hours = 20
    max_effort_hours = 24
    compensation_type = "paid"
    compensation_amount = Decimal("500")
    compensation_currency = "EUR"
    deadline = factory.LazyFunction(lambda: timezone.now() + timedelta(days=30))
    quiz = factory.LazyFunction(lambda: QuizBank.objects.get(pk="quiz-java"))
    requirements = factory.LazyFunction(list)
    evaluation_criteria = factory.LazyFunction(list)
    submission_instructions = factory.LazyFunction(list)
    status = Challenge.Status.PUBLISHED
    recruitment_opportunity = False


def engineer(**kwargs: object) -> User:
    user = UserFactory(**kwargs)
    grant(user, Role.ENGINEER)
    return user


def qualified_engineer(challenge: Challenge) -> User:
    user = engineer()
    now = timezone.now()
    Application.objects.create(challenge=challenge, engineer=user, status=Application.Status.QUALIFIED)
    QuizAttempt.objects.create(
        challenge=challenge,
        bank=challenge.quiz,
        engineer=user,
        started_at=now - timedelta(hours=1),
        deadline_at=now - timedelta(minutes=50),
        submitted_at=now - timedelta(minutes=52),
        passed=True,
        score=100,
        correct_count=10,
        total=10,
    )
    return user


def reviewer_for(company: Company) -> User:
    user = UserFactory()
    grant(user, Role.REVIEWER)
    CompanyMembership.objects.create(company=company, user=user, role=CompanyMembership.Role.REVIEWER)
    return user


RUBRIC_FOUR = {
    "correctness": 4,
    "code_quality": 4,
    "problem_solving": 4,
    "testing": 4,
    "documentation": 4,
    "communication": 4,
}
