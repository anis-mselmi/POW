from enum import StrEnum

from django.contrib.auth.models import Group

from .models import User


class Role(StrEnum):
    ENGINEER = "engineer"
    COMPANY = "company"
    REVIEWER = "reviewer"
    RECRUITER = "recruiter"
    ADMIN = "admin"


PRIORITY = (Role.ADMIN, Role.COMPANY, Role.REVIEWER, Role.RECRUITER, Role.ENGINEER)


def ensure_groups() -> None:
    for role in Role:
        Group.objects.get_or_create(name=role.value)


def role_names(user: User) -> list[str]:
    if not user.is_authenticated:
        return []
    names = set(user.groups.values_list("name", flat=True))
    return [role.value for role in PRIORITY if role.value in names]


def has_role(user: User, role: Role) -> bool:
    return bool(user.is_authenticated) and user.groups.filter(name=role.value).exists()


def grant(user: User, role: Role) -> None:
    ensure_groups()
    user.groups.add(Group.objects.get(name=role.value))
