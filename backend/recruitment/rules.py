from .models import PipelineEntry

Stage = PipelineEntry.Stage

PROGRESS_ORDER: tuple[str, ...] = (
    Stage.QUALIFIED,
    Stage.CHALLENGE_COMPLETED,
    Stage.SHORTLISTED,
    Stage.INTERVIEW,
    Stage.OFFER,
    Stage.HIRED,
)
AUTOMATIC_TARGETS = frozenset({Stage.QUALIFIED, Stage.CHALLENGE_COMPLETED})
INACTIVE = frozenset({Stage.HIRED, Stage.REJECTED})


def stage_rank(stage: str) -> int:
    return PROGRESS_ORDER.index(stage) if stage in PROGRESS_ORDER else -1


def auto_advance(current: str | None, target: str) -> str:
    """Automatic (system) events may only move a candidate forward, and never into offer or hired."""
    if current is None:
        return target
    if current == Stage.REJECTED:
        return current
    return target if stage_rank(target) > stage_rank(current) else current


def move_error(current: str, target: str) -> str | None:
    if current == target:
        return "Candidate is already in this stage."
    if target == Stage.HIRED and current != Stage.OFFER:
        return "A candidate can only be marked hired after an offer."
    if target == Stage.OFFER and stage_rank(current) < stage_rank(Stage.INTERVIEW):
        return "An offer requires a completed interview stage."
    if current == Stage.HIRED:
        return "Hired candidates cannot be moved."
    return None
