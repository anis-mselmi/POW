import pytest

from quizzes.grading import grade, is_answer_correct, retake_status, round_half_up


@pytest.mark.parametrize(
    ("correct", "selected", "expected"),
    [
        (["a"], ["a"], True),
        (["a"], [], False),
        (["a"], ["b"], False),
        (["a", "c"], ["c", "a"], True),
        (["a", "c"], ["a"], False),
        (["a", "c"], ["a", "c", "d"], False),
        (["a"], ["a", "a"], False),
    ],
)
def test_multi_select_must_match_the_exact_set(correct: list[str], selected: list[str], expected: bool) -> None:
    assert is_answer_correct(correct, selected) is expected


def test_rounding_matches_javascript_math_round_for_halves() -> None:
    assert round_half_up(62.5) == 63
    assert round_half_up(66.666) == 67
    assert round_half_up(0.0) == 0


def test_grade_scores_and_passes_at_threshold() -> None:
    questions = [
        ("q1", ["a"]),
        ("q2", ["b"]),
        ("q3", ["c"]),
        ("q4", ["d"]),
        ("q5", ["e"]),
        ("q6", ["f"]),
        ("q7", ["g"]),
        ("q8", ["h"]),
        ("q9", ["i"]),
        ("q10", ["j"]),
    ]
    answers = {f"q{i}": ([f"{'abcdefghij'[i - 1]}"] if i <= 7 else ["zz"]) for i in range(1, 11)}
    result = grade(questions, answers, passing_score=70)
    assert result.correct_count == 7
    assert result.score == 70
    assert result.passed is True


def test_grade_fails_below_threshold_and_treats_missing_as_wrong() -> None:
    result = grade([("q1", ["a"]), ("q2", ["b"])], {"q1": ["a"]}, passing_score=70)
    assert result.score == 50
    assert result.passed is False
    assert [r.correct for r in result.results] == [True, False]


def test_empty_quiz_scores_zero() -> None:
    result = grade([], {}, passing_score=70)
    assert result.score == 0
    assert result.passed is False


def test_retake_allows_until_max_and_blocks_after_pass() -> None:
    assert retake_status(3, []).allowed is True
    assert retake_status(3, [False, False]).remaining == 1
    blocked = retake_status(3, [False, False, False])
    assert blocked.allowed is False
    assert blocked.reason == "All 3 attempts have been used for this challenge."
    passed = retake_status(3, [False, True])
    assert passed.allowed is False
    assert passed.reason == "You already passed this qualification."
