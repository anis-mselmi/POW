"""The only module that calls PredictorProtocol. Views, tasks and other apps call these services.

AI suggests, a human decides: every output carries its source (model or rules) and nothing here writes a decision.
"""

import logging
import uuid
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from pow_ml.events import EventType
from pow_ml.interface import PredictorProtocol
from pow_ml.schemas import ChallengeIn, EngineerIn, MatchOut, RankResult

from accounts.models import User
from challenges.models import Application, Challenge
from core.errors import conflict
from core.tasks import enqueue
from events.models import Event
from events.services import build_event, log_event
from submissions.models import Evaluation, Submission
from submissions.rules import CONTRACT_DECISION, to_contract_scores

from . import adapters, runtime
from .models import DraftScore, PredictionRun, SkillLevel
from .routing import routes_to_model

logger = logging.getLogger(__name__)

REPORT_WINDOW_DAYS = 30
SHADOW_TASK = "ai.tasks.shadow_rank"


@dataclass(frozen=True)
class Serving:
    predictor: PredictorProtocol
    source: str
    model_version: str
    fallback: bool


@dataclass(frozen=True)
class Ranked:
    items: list[MatchOut]
    source: str
    model_version: str
    fallback: bool
    excluded: list[str] = field(default_factory=list)
    session_id: str | None = None


def serving_for(user_id: int) -> Serving:
    rt = runtime.current()
    if rt.model is not None and routes_to_model(user_id, settings.AI_MODEL_TRAFFIC_PERCENT):
        version = rt.model.info().get("model_version", "model")
        return Serving(predictor=rt.model, source="model", model_version=version, fallback=False)
    rules_version = rt.rules.info()["model_version"]
    fallback = rt.backend == "model" and rt.model is None
    return Serving(predictor=rt.rules, source="rules", model_version=rules_version, fallback=fallback)


def _record(
    kind: str, serving: Serving, *, status: str = PredictionRun.Status.OK, entity_id: object = "", note: str = ""
) -> PredictionRun:
    return PredictionRun.objects.create(
        kind=kind,
        source=serving.source,
        model_version=serving.model_version,
        served_by_fallback=serving.fallback,
        status=status,
        entity_id=str(entity_id or ""),
        note=note[:300],
    )


def _open_challenges() -> list[Challenge]:
    return list(
        Challenge.objects.filter(status=Challenge.Status.PUBLISHED)
        .select_related("company")
        .order_by("-created_at")[:200]
    )


def _log_impressions(user: User, result: RankResult, challenges: dict[str, Challenge], session_id: str) -> int:
    """One match_impression per shown item that carries a feature vector. Items without features are skipped,
    never logged with an invented snapshot. Written in one bulk insert."""
    rows: list[Event] = []
    for position, item in enumerate(result.items):
        challenge = challenges.get(item.id)
        if challenge is None or item.features is None:
            continue
        rows.append(
            build_event(
                EventType.MATCH_IMPRESSION,
                actor_id=str(user.pk),
                entity_id=str(challenge.pk),
                payload={
                    "position": position,
                    "score": item.score,
                    "source": result.source,
                    "model_version": result.model_version,
                    "feature_snapshot": item.features,
                    "session_id": session_id,
                    "surface": "engineer_matches",
                },
                model_version=result.model_version,
                is_synthetic=user.is_synthetic,
            )
        )
    Event.objects.bulk_create(rows)
    return len(rows)


def rank_for_engineer(user: User) -> Ranked:
    try:
        engineer: EngineerIn = adapters.engineer_to_ai(user)
    except adapters.AvailabilityMissing as exc:
        raise conflict(str(exc), "availability_required") from exc
    challenges = _open_challenges()
    inputs: list[ChallengeIn] = [adapters.challenge_to_ai(c) for c in challenges]
    serving = serving_for(user.pk)
    result: RankResult = serving.predictor.rank(engineer, inputs)
    by_key = {str(c.pk): c for c in challenges}
    session_id = str(uuid.uuid4())
    with transaction.atomic():
        _record("rank", serving, entity_id=user.pk)
        _log_impressions(user, result, by_key, session_id=session_id)
    _maybe_shadow(user.pk, serving, [c.pk for c in challenges])
    return Ranked(
        items=list(result.items),
        source=result.source,
        model_version=result.model_version,
        fallback=serving.fallback,
        session_id=session_id,
    )


def _maybe_shadow(user_id: int, serving: Serving, challenge_ids: list[int]) -> None:
    rt = runtime.current()
    if not settings.AI_SHADOW or rt.model is None or serving.source != "rules":
        return
    enqueue(SHADOW_TASK, [user_id, challenge_ids])


def rank_candidates(recruiter: User, challenge: Challenge) -> Ranked:
    applicants = [a.engineer for a in Application.objects.filter(challenge=challenge).select_related("engineer")]
    engineers: list[EngineerIn] = []
    excluded: list[str] = []
    for person in applicants:
        try:
            engineers.append(adapters.engineer_to_ai(person))
        except adapters.AvailabilityMissing:
            excluded.append(str(person.pk))
    serving = serving_for(recruiter.pk)
    result = serving.predictor.rank_candidates(adapters.challenge_to_ai(challenge), engineers)
    _record("rank_candidates", serving, entity_id=challenge.pk)
    return Ranked(
        items=list(result.items),
        source=result.source,
        model_version=result.model_version,
        fallback=serving.fallback,
        excluded=excluded,
    )


def refresh_skill_levels(user: User) -> list[SkillLevel]:
    answers = adapters.quiz_answers_to_ai(user)
    serving = serving_for(user.pk)
    if not answers:
        _record(
            "skill_levels", serving, status=PredictionRun.Status.SKIPPED, entity_id=user.pk, note="No quiz answers yet."
        )
        return []
    result = serving.predictor.skill_levels(str(user.pk), answers)
    rows: list[SkillLevel] = []
    with transaction.atomic():
        spelling = {a.skill.lower(): a.skill for a in answers}
        for skill, level in result.levels.items():
            row, _ = SkillLevel.objects.update_or_create(
                user=user,
                skill=spelling.get(skill.lower(), skill),
                defaults={"level": float(level), "source": result.source, "model_version": result.model_version},
            )
            rows.append(row)
        _record("skill_levels", serving, entity_id=user.pk)
    return rows


def prescore_submission(submission: Submission) -> PredictionRun:
    """Ask the predictor for a draft rubric and store it when one comes back. Rules return none."""
    serving = serving_for(submission.engineer_id)
    result = serving.predictor.score(adapters.submission_to_ai(submission))
    with transaction.atomic():
        if result.draft is not None:
            DraftScore.objects.create(
                submission=submission,
                scores=result.draft.model_dump(),
                confidence=result.confidence,
                source=result.source,
                model_version=result.model_version,
            )
        note = "" if result.draft is not None else "No draft from the predictor."
        return _record("score", serving, entity_id=submission.pk, note=note)


def latest_draft(submission: Submission) -> DraftScore | None:
    return DraftScore.objects.filter(submission=submission).order_by("-created_at", "-id").first()


def draft_for_reviewer(reviewer: User, submission: Submission) -> dict[str, Any]:
    """The stored draft; computed once here when the submit-time task never ran (worker down, seeded data)."""
    row = latest_draft(submission)
    if row is None and submission.submitted_at is not None:
        try:
            prescore_submission(submission)
        except Exception as exc:
            logger.warning("on-demand draft for submission %s failed, none shown: %s", submission.pk, exc)
        row = latest_draft(submission)
    rules_info = runtime.current().rules.info()
    draft = row.scores if row else None
    confidence = row.confidence if row else None
    source = row.source if row else rules_info["name"]
    model_version = row.model_version if row else rules_info["model_version"]
    log_event(
        EventType.DRAFT_SCORE_SHOWN,
        actor_id=str(reviewer.pk),
        entity_id=str(submission.pk),
        payload={"submission_id": str(submission.pk), "draft": draft, "confidence": confidence, "source": source},
        model_version=model_version,
    )
    reason = None if row else "No draft score is available from the predictor."
    return {
        "draft": draft,
        "confidence": confidence,
        "source": source,
        "model_version": model_version,
        "reason": reason,
    }


def record_evaluation(reviewer: User, evaluation: Evaluation, scores: dict[str, int]) -> None:
    """Log evaluation_submitted on the contract's 0-100 scale. Overridden means the final differs from the draft."""
    final = to_contract_scores(scores)
    row = latest_draft(evaluation.submission)
    draft = row.scores if row else None
    overridden = draft is not None and any(final[key] != draft[key] for key in final)
    log_event(
        EventType.EVALUATION_SUBMITTED,
        actor_id=str(reviewer.pk),
        entity_id=str(evaluation.submission_id),
        payload={
            "submission_id": str(evaluation.submission_id),
            "final": final,
            "decision": CONTRACT_DECISION[evaluation.decision],
            "draft": draft,
            "overridden": overridden,
        },
        model_version=row.model_version if row else None,
    )
    evaluation.draft = draft
    evaluation.overridden = overridden
    evaluation.save(update_fields=["draft", "overridden"])


def info() -> dict[str, Any]:
    rt = runtime.current()
    since = timezone.now() - timedelta(days=REPORT_WINDOW_DAYS)
    runs = PredictionRun.objects.filter(created_at__gte=since)
    total = runs.count()
    fallback = runs.filter(served_by_fallback=True).count()
    evaluations = Evaluation.objects.filter(created_at__gte=since, draft__isnull=False)
    total_drafts = evaluations.count()
    overridden = evaluations.filter(overridden=True).count()
    return {
        "backend": rt.backend,
        "predictor": rt.rules.info() if rt.model is None else rt.model.info(),
        "rules": rt.rules.info(),
        "model_available": rt.model is not None,
        "model_error": rt.model_error,
        "revisions": rt.revisions,
        "traffic_percent": settings.AI_MODEL_TRAFFIC_PERCENT,
        "shadow": settings.AI_SHADOW,
        "window_days": REPORT_WINDOW_DAYS,
        "runs": total,
        "fallback_rate": None if total == 0 else round(fallback / total, 4),
        "override_rate": None if total_drafts == 0 else round(overridden / total_drafts, 4),
    }


def skill_levels_for(user: User) -> list[SkillLevel]:
    return list(SkillLevel.objects.filter(user=user))
