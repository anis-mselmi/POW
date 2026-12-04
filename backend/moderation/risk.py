"""Transparent, rule-based indicators. They inform human moderators and never block or penalise anyone.

Port of shared/challenge-risk.ts. Thresholds and wording follow the legacy rules.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

Risk = Literal["low", "medium", "high"]

PAYMENT_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"\b(registration|application|processing|training|onboarding)\s+fee\b", re.I),
        "asks candidates to pay a fee",
    ),
    (
        re.compile(r"\b(western union|moneygram|gift ?cards?|crypto(currency)?|bitcoin|usdt)\b", re.I),
        "mentions an untraceable payment method",
    ),
    (
        re.compile(r"\b(pay|send|transfer)\b.{0,40}\b(deposit|upfront|in advance)\b", re.I),
        "requests an upfront payment",
    ),
    (re.compile(r"\b(whatsapp|telegram)\b.{0,40}\b(contact|message|reach)\b", re.I), "moves contact off-platform"),
)
MISLEADING_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bguaranteed? (job|hire|offer|placement)\b", re.I), "promises a guaranteed job"),
    (re.compile(r"\b(no interview|instant hire|hired immediately)\b", re.I), "promises hiring without evaluation"),
)
UNPAID_EFFORT_LIMIT_HOURS = 8
DUPLICATE_THRESHOLD = 0.7
WORD_MIN_LENGTH = 3
IDENTICAL_TEXT_MIN = 40
REPEAT_DUPLICATE_THRESHOLD = 2


def plural(count: int) -> str:
    return "" if count == 1 else "s"


@dataclass(frozen=True)
class Indicator:
    rule: str
    risk: Risk
    reason: str
    evidence: dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class ChallengeFacts:
    id: str
    company_id: str
    title: str
    summary: str
    description: str
    category: str
    compensation_type: str
    compensation_amount: float
    max_effort_hours: int
    estimated_hours: int
    has_vacancy: bool = False


@dataclass(frozen=True)
class SubmissionFacts:
    id: str
    challenge_id: str
    engineer_id: str
    evidence_urls: tuple[str, ...]
    explanation: str


def _words(text: str) -> set[str]:
    return {w for w in re.sub(r"[^a-z0-9 ]", " ", text.lower()).split() if len(w) >= WORD_MIN_LENGTH}


def jaccard(a: str, b: str) -> float:
    left, right = _words(a), _words(b)
    if not left or not right:
        return 0.0
    return len(left & right) / len(left | right)


def challenge_indicators(challenge: ChallengeFacts, others: Sequence[ChallengeFacts] = ()) -> list[Indicator]:
    out: list[Indicator] = []
    text = f"{challenge.title}\n{challenge.summary}\n{challenge.description}"
    for pattern, label in PAYMENT_PATTERNS:
        match = pattern.search(text)
        if match:
            out.append(
                Indicator("external-payment-request", "high", f"Challenge text {label}.", {"match": match.group(0)})
            )
    for pattern, label in MISLEADING_PATTERNS:
        match = pattern.search(text)
        if match:
            out.append(
                Indicator("misleading-opportunity", "medium", f"Challenge text {label}.", {"match": match.group(0)})
            )
    if challenge.category == "hiring" and not challenge.has_vacancy:
        out.append(
            Indicator(
                "hiring-without-vacancy",
                "low",
                "Labelled as a hiring challenge but not linked to a vacancy.",
                {"category": "hiring"},
            )
        )
    unpaid = challenge.compensation_type == "unpaid" or challenge.compensation_amount == 0
    if unpaid and challenge.max_effort_hours > UNPAID_EFFORT_LIMIT_HOURS:
        risk: Risk = "high" if challenge.max_effort_hours > 2 * UNPAID_EFFORT_LIMIT_HOURS else "medium"
        out.append(
            Indicator(
                "excessive-unpaid-workload",
                risk,
                f"Unpaid challenge with an effort cap of {challenge.max_effort_hours}h "
                f"(policy limit {UNPAID_EFFORT_LIMIT_HOURS}h).",
                {"maxEffortHours": challenge.max_effort_hours},
            )
        )
    if challenge.max_effort_hours > challenge.estimated_hours * 2.5:
        out.append(
            Indicator(
                "effort-cap-inconsistent",
                "low",
                f"Effort cap ({challenge.max_effort_hours}h) is far above the estimate ({challenge.estimated_hours}h).",
                {"estimatedHours": challenge.estimated_hours, "maxEffortHours": challenge.max_effort_hours},
            )
        )
    duplicates = [
        o.id
        for o in others
        if o.id != challenge.id
        and o.company_id == challenge.company_id
        and jaccard(f"{o.title} {o.summary}", f"{challenge.title} {challenge.summary}") >= DUPLICATE_THRESHOLD
    ]
    if duplicates:
        out.append(
            Indicator(
                "duplicate-challenge-posting",
                "medium" if len(duplicates) >= REPEAT_DUPLICATE_THRESHOLD else "low",
                f"Near-identical to {len(duplicates)} other posting{plural(len(duplicates))} from the same company.",
                {"duplicates": duplicates},
            )
        )
    return out


def submission_indicators(submissions: Sequence[SubmissionFacts]) -> list[tuple[str, Indicator]]:
    """Returns (submission id, indicator) pairs for batch review."""
    out: list[tuple[str, Indicator]] = []
    by_url: dict[str, list[SubmissionFacts]] = {}
    for submission in submissions:
        for url in submission.evidence_urls:
            by_url.setdefault(url.strip().lower().split("#")[0].split("?")[0].rstrip("/"), []).append(submission)
    for url, group in by_url.items():
        engineers = {s.engineer_id for s in group}
        challenges = {s.challenge_id for s in group}
        ids = [s.id for s in group]
        if len(engineers) > 1:
            out.extend(
                (
                    sid,
                    Indicator(
                        "evidence-claimed-by-multiple-engineers",
                        "high",
                        f"The same evidence link was submitted by {len(engineers)} different engineers.",
                        {"url": url},
                    ),
                )
                for sid in ids
            )
        elif len(challenges) > 1:
            out.extend(
                (
                    sid,
                    Indicator(
                        "evidence-reused-across-challenges",
                        "medium",
                        f"One engineer reused the same evidence for {len(challenges)} different challenges.",
                        {"url": url},
                    ),
                )
                for sid in ids
            )
    by_text: dict[str, list[SubmissionFacts]] = {}
    for submission in submissions:
        key = re.sub(r"\s+", " ", submission.explanation.strip().lower())
        if len(key) >= IDENTICAL_TEXT_MIN:
            by_text.setdefault(key, []).append(submission)
    for group in by_text.values():
        if len(group) > 1:
            engineer_ids = sorted({s.engineer_id for s in group})
            out.extend(
                (
                    s.id,
                    Indicator(
                        "identical-submission-text",
                        "medium",
                        f"{len(group)} submissions share an identical technical explanation.",
                        {"engineers": engineer_ids},
                    ),
                )
                for s in group
            )
    return out
