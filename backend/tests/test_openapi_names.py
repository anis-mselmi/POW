from ninja import Schema

import pow.api  # noqa: F401

PROJECT_APPS = (
    "accounts",
    "ai",
    "certificates",
    "challenges",
    "companies",
    "core",
    "events",
    "moderation",
    "notifications",
    "pow",
    "quizzes",
    "recruitment",
    "submissions",
)


def _subclasses(cls: type) -> set[type]:
    found: set[type] = set()
    subclasses: list[type] = type.__subclasses__(cls)
    for sub in subclasses:
        found.add(sub)
        found |= _subclasses(sub)
    return found


def test_schema_names_are_unique_so_openapi_components_do_not_collide() -> None:
    """Ninja names OpenAPI components by class name; two schemas with one name silently share a component."""
    seen: dict[str, str] = {}
    clashes: list[str] = []
    for cls in _subclasses(Schema):
        if not cls.__module__.startswith(PROJECT_APPS):
            continue
        other = seen.setdefault(cls.__name__, cls.__module__)
        if other != cls.__module__:
            clashes.append(f"{cls.__name__}: {other} and {cls.__module__}")
    assert not clashes, clashes
