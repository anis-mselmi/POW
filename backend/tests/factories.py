import factory

from accounts.models import User
from accounts.roles import Role, grant
from companies.checks import normalize_name
from companies.models import Company


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User

    email = factory.Sequence(lambda n: f"person{n}@example.com")
    name = factory.Sequence(lambda n: f"Person {n}")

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
