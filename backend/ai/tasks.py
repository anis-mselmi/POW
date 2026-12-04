from celery import shared_task
from pow_ml.schemas import ChallengeIn

from accounts.models import User
from challenges.models import Challenge
from submissions.models import Submission

from . import adapters, runtime, services
from .models import PredictionRun


@shared_task(name="ai.tasks.refresh_skill_levels")
def refresh_skill_levels_task(user_id: int) -> int:
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return 0
    return len(services.refresh_skill_levels(user))


@shared_task(name="ai.tasks.prescore_submission")
def prescore_submission_task(submission_id: int) -> str:
    submission = Submission.objects.filter(pk=submission_id).first()
    if submission is None:
        return "missing"
    return services.prescore_submission(submission).status


@shared_task(name="ai.tasks.shadow_rank")
def shadow_rank_task(user_id: int, challenge_ids: list[int]) -> str:
    rt = runtime.current()
    if rt.model is None:
        return "no-model"
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return "missing"
    engineer = adapters.engineer_to_ai(user)
    inputs: list[ChallengeIn] = [adapters.challenge_to_ai(c) for c in Challenge.objects.filter(pk__in=challenge_ids)]
    result = rt.model.rank(engineer, inputs)
    PredictionRun.objects.create(
        kind=PredictionRun.Kind.SHADOW,
        source=result.source,
        model_version=result.model_version,
        served_by_fallback=False,
        entity_id=str(user_id),
    )
    return "ok"
