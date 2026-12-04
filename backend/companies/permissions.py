from accounts.models import User
from accounts.roles import Role, has_role

from .models import Company, CompanyMembership


def owned_company(user: User) -> Company | None:
    return Company.objects.filter(owner=user).first()


def membership_role(user: User, company: Company) -> str | None:
    if company.owner_id == user.pk:
        return "owner"
    membership = CompanyMembership.objects.filter(company=company, user=user).first()
    return membership.role if membership else None


def can_review(user: User, company: Company) -> bool:
    return has_role(user, Role.REVIEWER) and membership_role(user, company) == CompanyMembership.Role.REVIEWER


def can_recruit(user: User, company: Company) -> bool:
    role = membership_role(user, company)
    return role in ("owner", CompanyMembership.Role.RECRUITER)


def company_staff_ids(company: Company, roles: tuple[str, ...] = ("owner", "reviewer", "recruiter")) -> list[int]:
    ids: list[int] = []
    if "owner" in roles:
        ids.append(company.owner_id)
    ids.extend(
        CompanyMembership.objects.filter(company=company, role__in=[r for r in roles if r != "owner"]).values_list(
            "user_id", flat=True
        )
    )
    return list(dict.fromkeys(ids))
