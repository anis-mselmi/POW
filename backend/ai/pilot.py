"""Live counters for the pilot. Only real (non-synthetic) rows count.

Funnel definitions (ranking outcome = one shown challenge for one real engineer):
- shown: a real match_impression for (engineer, challenge)
- applied: that engineer applied to that challenge
- passed: that engineer passed the challenge's quiz
- accepted: that engineer's submission for that challenge was accepted

Gate thresholds are pow-ml's Gate B targets.
"""

from dataclasses import dataclass
from typing import Any

from pow_ml.events import EventType

from events.models import Event
from quizzes.models import QuizAnswer, QuizAttempt
from submissions.models import Evaluation, Submission

GATE_B = {"ranking_outcomes": 300, "quiz_answers": 1000, "graded_submissions": 200}


@dataclass(frozen=True)
class Funnel:
    shown: int
    applied: int
    passed: int
    accepted: int


def _pairs(event_type: EventType) -> set[tuple[int, int]]:
    rows = Event.objects.filter(type=event_type.value, is_synthetic=False).values_list("actor_id", "entity_id")
    pairs: set[tuple[int, int]] = set()
    for actor, entity in rows.iterator():
        if actor.isdigit() and entity.isdigit():
            pairs.add((int(actor), int(entity)))
    return pairs


def funnel() -> Funnel:
    shown = _pairs(EventType.MATCH_IMPRESSION)
    applied = _pairs(EventType.APPLIED)
    real_engineers = QuizAttempt.objects.filter(engineer__is_synthetic=False)
    passed = {
        (a.engineer_id, a.challenge_id) for a in real_engineers.filter(passed=True).only("engineer_id", "challenge_id")
    }
    accepted = {
        (s.engineer_id, s.challenge_id)
        for s in Submission.objects.filter(status=Submission.Status.ACCEPTED, engineer__is_synthetic=False).only(
            "engineer_id", "challenge_id"
        )
    }
    return Funnel(
        shown=len(shown),
        applied=len(shown & applied),
        passed=len(shown & applied & passed),
        accepted=len(shown & applied & accepted),
    )


def counters() -> dict[str, Any]:
    graded = Evaluation.objects.filter(submission__engineer__is_synthetic=False, reviewer__is_synthetic=False).count()
    answers = QuizAnswer.objects.filter(attempt__engineer__is_synthetic=False).count()
    outcomes = funnel()
    current = {
        "ranking_outcomes": outcomes.shown,
        "quiz_answers": answers,
        "graded_submissions": graded,
    }
    return {
        "funnel": {
            "shown": outcomes.shown,
            "applied": outcomes.applied,
            "passed": outcomes.passed,
            "accepted": outcomes.accepted,
        },
        "counts": current,
        "gate_b": {
            key: {"current": current[key], "target": target, "met": current[key] >= target}
            for key, target in GATE_B.items()
        },
        "synthetic_excluded": True,
    }
