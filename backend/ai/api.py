from datetime import datetime

from django.contrib.auth import get_user_model
from django.http import HttpRequest
from ninja import Router, Schema
from pow_ml.serve import SYNTHETIC_SUFFIX as SYNTHETIC_DEMO_SUFFIX

from accounts.permissions import current_user, require_roles
from accounts.roles import Role
from challenges.models import Challenge
from companies.permissions import can_recruit
from core.errors import forbidden, not_found
from core.ratelimit import by_user, rate_limit
from submissions.models import Submission
from submissions.services import reviewer_context

from . import pilot, services

RELEVANCE_NOTE = "Relevance, not a hiring prediction."
User = get_user_model()
matches_router = Router(tags=["ai"])
candidates_router = Router(tags=["ai"])
draft_router = Router(tags=["ai"])
skills_router = Router(tags=["ai"])
info_router = Router(tags=["ai"])


def _label(source: str) -> str:
    return "AI" if source == "model" else "Rules"


def _synthetic_demo(model_version: str) -> bool:
    """True when a synthetic-trained model served the result (local demo mode only, never production)."""
    return model_version.endswith(SYNTHETIC_DEMO_SUFFIX)


class MatchOut(Schema):
    challenge_id: int
    title: str
    company_name: str
    score: int
    eligible: bool
    reasons: list[str]
    missing_skills: list[str]
    source: str
    ai_label: str
    synthetic_demo: bool = False
    note: str
    session_id: str | None = None


class CandidateOut(Schema):
    engineer_id: int
    engineer_name: str
    score: int
    eligible: bool
    reasons: list[str]
    missing_skills: list[str]
    source: str
    ai_label: str
    synthetic_demo: bool = False
    note: str
    excluded_without_availability: int


class DraftOut(Schema):
    submission_id: int
    draft: dict[str, float] | None
    confidence: float | None
    source: str
    ai_label: str
    synthetic_demo: bool = False
    model_version: str
    reason: str | None


class SkillOut(Schema):
    skill: str
    level: float
    label: str
    source: str
    synthetic_demo: bool = False
    model_version: str
    updated_at: datetime


class SkillsOut(Schema):
    measured: list[SkillOut]
    self_declared: list[str]


class InfoOut(Schema):
    data: dict[str, object]


@matches_router.get("", response=list[MatchOut], summary="Challenges ranked for the current engineer")
@rate_limit("matches", limit=60, window=60, key=by_user)
def matches(request: HttpRequest) -> list[MatchOut]:
    user = require_roles(request, [Role.ENGINEER])
    ranked = services.rank_for_engineer(user)
    by_id = {
        c.pk: c for c in Challenge.objects.select_related("company").filter(pk__in=[int(i.id) for i in ranked.items])
    }
    out: list[MatchOut] = []
    for item in ranked.items:
        challenge = by_id.get(int(item.id))
        if challenge is None:
            continue
        out.append(
            MatchOut(
                challenge_id=challenge.pk,
                title=challenge.title,
                company_name=challenge.company.legal_name,
                score=round(item.score * 100),
                eligible=item.eligible,
                reasons=list(item.reasons),
                missing_skills=list(item.missing_skills),
                source=ranked.source,
                ai_label=_label(ranked.source),
                synthetic_demo=_synthetic_demo(ranked.model_version),
                note=RELEVANCE_NOTE,
                session_id=ranked.session_id,
            )
        )
    return out


@candidates_router.get(
    "/{challenge_id}/candidates", response=list[CandidateOut], summary="Applicants ranked for a challenge"
)
@rate_limit("candidates", limit=60, window=60, key=by_user)
def candidates(request: HttpRequest, challenge_id: int) -> list[CandidateOut]:
    user = current_user(request)
    challenge = Challenge.objects.select_related("company").filter(pk=challenge_id).first()
    if challenge is None:
        raise not_found("Challenge not found")
    if not can_recruit(user, challenge.company):
        raise forbidden("Only the company and its recruiters can see ranked candidates.", "not_recruiter")
    ranked = services.rank_candidates(user, challenge)
    people = {u.pk: u for u in User.objects.filter(pk__in=[int(i.id) for i in ranked.items])}
    return [
        CandidateOut(
            engineer_id=int(item.id),
            engineer_name=people[int(item.id)].name,
            score=round(item.score * 100),
            eligible=item.eligible,
            reasons=list(item.reasons),
            missing_skills=list(item.missing_skills),
            source=ranked.source,
            ai_label=_label(ranked.source),
            synthetic_demo=_synthetic_demo(ranked.model_version),
            note=RELEVANCE_NOTE,
            excluded_without_availability=len(ranked.excluded),
        )
        for item in ranked.items
        if int(item.id) in people
    ]


@draft_router.get(
    "/{submission_id}/draft", response=DraftOut, summary="AI draft rubric for a reviewer (suggestion only)"
)
@rate_limit("ai-draft", limit=60, window=60, key=by_user)
def draft(request: HttpRequest, submission_id: int) -> DraftOut:
    user = require_roles(request, [Role.REVIEWER])
    submission = Submission.objects.select_related("challenge__company", "engineer").filter(pk=submission_id).first()
    if submission is None:
        raise not_found("Submission not found")
    reviewer_context(user, submission)
    result = services.draft_for_reviewer(user, submission)
    return DraftOut(
        submission_id=submission.pk,
        draft=result["draft"],
        confidence=result["confidence"],
        source=result["source"],
        ai_label=_label(result["source"]),
        synthetic_demo=_synthetic_demo(result["model_version"]),
        model_version=result["model_version"],
        reason=result["reason"],
    )


@skills_router.get("/skills", response=SkillsOut, summary="Skill levels measured by quizzes for the current engineer")
def my_skills(request: HttpRequest) -> SkillsOut:
    user = require_roles(request, [Role.ENGINEER])
    rows = services.skill_levels_for(user)
    return SkillsOut(
        measured=[
            SkillOut(
                skill=r.skill,
                level=r.level,
                label="measured by quiz",
                source=r.source,
                synthetic_demo=_synthetic_demo(r.model_version),
                model_version=r.model_version,
                updated_at=r.updated_at,
            )
            for r in rows
        ],
        self_declared=[],
    )


@info_router.get("/info", response=InfoOut, summary="AI backend status (admin)")
def ai_info(request: HttpRequest) -> InfoOut:
    require_roles(request, [Role.ADMIN])
    return InfoOut(data=services.info())


class FunnelOut(Schema):
    shown: int
    applied: int
    passed: int
    accepted: int


class GateItemOut(Schema):
    current: int
    target: int
    met: bool


class AiDataOut(Schema):
    funnel: FunnelOut
    counts: dict[str, int]
    gate_b: dict[str, GateItemOut]
    synthetic_excluded: bool


@info_router.get(
    "/data", response=AiDataOut, summary="Pilot data counters: real labelled outcomes against Gate B (admin)"
)
def ai_data(request: HttpRequest) -> AiDataOut:
    require_roles(request, [Role.ADMIN])
    return AiDataOut(**pilot.counters())
