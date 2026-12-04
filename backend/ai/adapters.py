"""Converts app models into pow_ml.schemas inputs. The only place that builds contract objects.

Mappings follow pow-ml's CHANGELOG (v0.1.0): difficulty beginner..expert -> 1..4, the engineer's
preferred difficulty the same way, and the challenge category sent as the engineering field.
"""

from typing import Any

from pow_ml.schemas import ChallengeIn, EngineerIn, QuizAnswerIn, SubmissionEvidence, SubmissionIn

from accounts.models import EngineerProfile, User
from challenges.models import Challenge
from quizzes.models import QuizAnswer, QuizAttempt
from submissions.models import EvidenceCheck, Submission

from .models import SkillLevel

DIFFICULTY_LEVEL = {"beginner": 1, "intermediate": 2, "advanced": 3, "expert": 4}
DEMOGRAPHIC_KEYS = frozenset(
    {
        "gender",
        "age",
        "birth_date",
        "nationality",
        "ethnicity",
        "religion",
        "disability",
        "marital_status",
        "pregnancy",
        "photo",
        "address",
    }
)
MEASURED_LEVEL_MIN = 1
MEASURED_LEVEL_SPAN = 4
GITHUB_COMMIT_PAGE = 100


class AvailabilityMissing(Exception):
    pass


def measured_level(level: float) -> int:
    return max(1, min(5, round(MEASURED_LEVEL_MIN + MEASURED_LEVEL_SPAN * level)))


def challenge_to_ai(challenge: Challenge) -> ChallengeIn:
    compensation = (
        float(challenge.compensation_amount)
        if challenge.compensation_currency == "TND" and challenge.compensation_type != "unpaid"
        else None
    )
    return ChallengeIn(
        id=str(challenge.pk),
        title=challenge.title,
        summary=challenge.summary,
        description=challenge.description,
        technologies=list(challenge.technologies),
        category=challenge.field,
        difficulty=DIFFICULTY_LEVEL[challenge.difficulty],
        effort_hours=challenge.max_effort_hours,
        compensation_tnd=compensation,
        deadline=challenge.deadline,
        published=challenge.status == Challenge.Status.PUBLISHED,
    )


def _profile(user: User) -> EngineerProfile:
    profile = EngineerProfile.objects.filter(user=user).first()
    if profile is None or profile.availability_hours_per_week is None:
        raise AvailabilityMissing("Set your availability in hours per week to get matched.")
    return profile


def _history(user: User) -> dict[str, Any]:
    attempts = QuizAttempt.objects.filter(engineer=user)
    total = attempts.count()
    return {
        "accepted_count": Submission.objects.filter(engineer=user, status=Submission.Status.ACCEPTED).count(),
        "submitted_count": Submission.objects.filter(engineer=user).exclude(status=Submission.Status.DRAFT).count(),
        "quiz_pass_rate": (attempts.filter(passed=True).count() / total) if total else None,
    }


def measured_skills(user: User) -> list[dict[str, Any]]:
    return [
        {"name": row.skill, "level": measured_level(row.level), "evidence": "verified"}
        for row in SkillLevel.objects.filter(user=user)
    ]


def engineer_to_ai(user: User) -> EngineerIn:
    profile = _profile(user)
    preferred = DIFFICULTY_LEVEL.get(profile.preferred_difficulty)
    return EngineerIn(
        id=str(user.pk),
        headline=profile.headline,
        specialization=profile.specialization,
        skills=measured_skills(user),
        interests=list(profile.interests),
        availability_hours_per_week=profile.availability_hours_per_week,
        preferred_difficulty=preferred,
        history=_history(user),
    )


def quiz_answers_to_ai(user: User) -> list[QuizAnswerIn]:
    rows = QuizAnswer.objects.filter(attempt__engineer=user).select_related("question")
    return [
        QuizAnswerIn(
            engineer_id=str(user.pk),
            question_id=row.question_id,
            skill=row.question.skill,
            difficulty=row.question.difficulty,
            correct=row.correct,
            time_ms=row.time_ms,
        )
        for row in rows
    ]


def assert_no_demographics(payload: dict[str, Any]) -> None:
    leaked = DEMOGRAPHIC_KEYS.intersection(payload)
    if leaked:
        raise ValueError(f"demographic fields must never reach the predictor: {sorted(leaked)}")


def _github_commit_count(submission: Submission) -> int | None:
    check = (
        EvidenceCheck.objects.filter(submission=submission, kind=EvidenceCheck.Kind.GITHUB_PR)
        .order_by("-checked_at")
        .first()
    )
    if check is None:
        return None
    commits = check.result.get("commits")
    if not isinstance(commits, dict) or not isinstance(commits.get("total"), int):
        return None
    total = commits["total"]
    return None if total >= GITHUB_COMMIT_PAGE else total


def submission_to_ai(submission: Submission) -> SubmissionIn:
    """Evidence counts are sent only when measured. Anything unknown is None, never zero."""
    return SubmissionIn(
        id=str(submission.pk),
        challenge=challenge_to_ai(submission.challenge),
        engineer_id=str(submission.engineer_id),
        explanation=submission.explanation,
        evidence=SubmissionEvidence(commits=_github_commit_count(submission), has_figma=bool(submission.figma_url)),
    )
