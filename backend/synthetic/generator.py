"""Pure, seeded sampling for synthetic pilot-like data. No database access.

Ground truth (hidden skills, preferences, reviewer bias) lives in these draws and in the HiddenProfile table.
The app never reads them. Names and demographics are decoration only and are never used as features.
"""

import math
import random
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from django.utils import timezone

WEEKDAY_WEIGHT = (1.0, 1.0, 1.0, 1.0, 1.0, 0.45, 0.35)
HOUR_WEIGHT = tuple(
    [
        0.05,
        0.03,
        0.02,
        0.02,
        0.02,
        0.05,
        0.2,
        0.5,
        0.9,
        1.0,
        1.0,
        0.95,
        0.85,
        0.95,
        1.0,
        0.95,
        0.85,
        0.6,
        0.45,
        0.35,
        0.3,
        0.25,
        0.15,
        0.1,
    ]
)
DIFFICULTY_CENTER = 2.5
ACCEPT_THRESHOLD = 0.72
CHALLENGE_DIFFICULTY_LEVEL = {"beginner": 1, "intermediate": 2, "advanced": 3, "expert": 4}
TOPICS = ("Java", "Spring Boot", "Python", "React", "TypeScript", "SQL", "Git", "Machine Learning", "UX & Design")
FIELDS = (
    "Backend",
    "Frontend",
    "Full-stack",
    "Data & ML",
    "DevOps & Cloud",
    "Product Design",
    "QA & Testing",
    "Mobile",
)
FIRST_NAMES_TN = (
    "Yasmine",
    "Amina",
    "Mehdi",
    "Ahmed",
    "Sana",
    "Rania",
    "Hichem",
    "Ines",
    "Walid",
    "Lina",
    "Khalil",
    "Nour",
)
FIRST_NAMES_INTL = (
    "Lucas",
    "Sofia",
    "Daniel",
    "Emma",
    "Liam",
    "Aisha",
    "Noah",
    "Mia",
    "Omar",
    "Chloe",
    "Pavel",
    "Hana",
)
LAST_NAMES = (
    "Ben Ali",
    "Trabelsi",
    "Karray",
    "Mansour",
    "Chaabane",
    "Costa",
    "Schmidt",
    "Rossi",
    "Haddad",
    "Kowalski",
    "Nguyen",
    "Silva",
)


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def p_correct(theta: float, difficulty: int) -> float:
    """2PL-style probability of a correct answer: discrimination 1, difficulty centred on 2.5 (scale 1..5)."""
    return sigmoid(theta - (difficulty - DIFFICULTY_CENTER))


@dataclass(frozen=True)
class Person:
    first_name: str
    last_name: str

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}"


def person(rng: random.Random) -> Person:
    pool = FIRST_NAMES_TN if rng.random() < 0.5 else FIRST_NAMES_INTL
    return Person(rng.choice(pool), rng.choice(LAST_NAMES))


def weighted_choice(rng: random.Random, items: tuple[Any, ...], weights: tuple[float, ...]) -> Any:
    return rng.choices(items, weights=weights, k=1)[0]


def sample_timestamp(rng: random.Random, start: datetime, months: int) -> datetime:
    """A time in the window with weekday and hour patterns (weekday bias, working-hours peak)."""
    days = months * 30
    for _ in range(100):
        day = start + timedelta(days=rng.randrange(days))
        if rng.random() < WEEKDAY_WEIGHT[day.weekday()] / max(WEEKDAY_WEIGHT):
            hour = weighted_choice(rng, tuple(range(24)), HOUR_WEIGHT)
            return day.replace(hour=hour, minute=rng.randrange(60), second=rng.randrange(60), microsecond=0)
    return start


def window_start(months: int, now: datetime | None = None) -> datetime:
    end = now or timezone.now()
    return (end - timedelta(days=months * 30)).replace(hour=0, minute=0, second=0, microsecond=0)


def company_activity(rng: random.Random, count: int) -> list[float]:
    """Heavy-tailed activity levels: a few companies post and review much more than the rest."""
    return [math.exp(rng.gauss(0.0, 0.8)) for _ in range(count)]


def rubric_score(rng: random.Random, theta: float, quality: float, reviewer_bias: float, difficulty: int) -> int:
    """Reviewer step 1..5 from true skill versus challenge difficulty, evidence quality (0..1), reviewer bias and noise."""
    raw = (
        3.0
        + 1.1 * theta
        - 0.6 * (difficulty - DIFFICULTY_CENTER)
        + 1.0 * (quality - 0.5)
        + reviewer_bias
        + rng.gauss(0.0, 0.45)
    )
    return max(1, min(5, round(raw)))


def accepted(scores: dict[str, int]) -> bool:
    return sum(scores.values()) / (len(scores) * 5) >= ACCEPT_THRESHOLD


def match_quality(rng: random.Random, pref_field: str, challenge_field: str, overlap: float) -> float:
    """Applying depends on match quality plus noise (never on demographics)."""
    base = (0.5 if pref_field == challenge_field else 0.15) + 0.4 * overlap
    return base + rng.gauss(0.0, 0.1)


def hour_of(ts: datetime) -> int:
    return ts.hour


def stable_fraction(value: str) -> float:
    """Deterministic 0..1 value from a string, for reproducible per-row choices."""
    import hashlib

    return int(hashlib.sha256(value.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
