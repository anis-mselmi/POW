from collections.abc import Iterable, Mapping
from dataclasses import dataclass


@dataclass(frozen=True)
class GradedQuestion:
    question_id: str
    correct: bool


@dataclass(frozen=True)
class Grade:
    score: int
    correct_count: int
    total: int
    passed: bool
    results: tuple[GradedQuestion, ...]


@dataclass(frozen=True)
class RetakeStatus:
    allowed: bool
    used: int
    remaining: int
    reason: str | None


def is_answer_correct(correct: Iterable[str], selected: Iterable[str]) -> bool:
    chosen = list(selected)
    expected = list(correct)
    if not chosen or len(chosen) != len(expected):
        return False
    return set(chosen) == set(expected)


def round_half_up(value: float) -> int:
    return int(value + 0.5)


def grade(questions: Iterable[tuple[str, list[str]]], answers: Mapping[str, list[str]], passing_score: int) -> Grade:
    results: list[GradedQuestion] = []
    for question_id, correct in questions:
        results.append(GradedQuestion(question_id, is_answer_correct(correct, answers.get(question_id, []))))
    total = len(results)
    correct_count = sum(1 for result in results if result.correct)
    score = 0 if total == 0 else round_half_up(correct_count / total * 100)
    return Grade(
        score=score, correct_count=correct_count, total=total, passed=score >= passing_score, results=tuple(results)
    )


def retake_status(max_attempts: int, attempts: Iterable[bool]) -> RetakeStatus:
    outcomes = list(attempts)
    used = len(outcomes)
    remaining = max(0, max_attempts - used)
    if any(outcomes):
        return RetakeStatus(False, used, remaining, "You already passed this qualification.")
    if remaining == 0:
        return RetakeStatus(False, used, remaining, f"All {max_attempts} attempts have been used for this challenge.")
    return RetakeStatus(True, used, remaining, None)
