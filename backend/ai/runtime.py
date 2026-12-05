import importlib
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from django.conf import settings
from pow_ml.interface import PredictorProtocol
from pow_ml.rules import RulesPredictor

logger = logging.getLogger("pow.ai")

MODEL_LOADER_MODULE = "pow_ml.serve"
MODEL_LOADER_FUNCTION = "load_all"


@dataclass(frozen=True)
class Runtime:
    backend: str
    rules: PredictorProtocol
    model: PredictorProtocol | None
    model_error: str | None
    revisions: dict[str, Any]


_state: dict[str, Runtime | None] = {"runtime": None}


def _load_model(revisions: dict[str, Any]) -> tuple[PredictorProtocol | None, str | None]:
    try:
        module = importlib.import_module(MODEL_LOADER_MODULE)
    except ModuleNotFoundError:
        return None, f"The pinned pow-ml has no model loader ({MODEL_LOADER_MODULE}.{MODEL_LOADER_FUNCTION})."
    loader = getattr(module, MODEL_LOADER_FUNCTION, None)
    if loader is None:
        return None, f"{MODEL_LOADER_MODULE} does not provide {MODEL_LOADER_FUNCTION}."
    try:
        options = {"allow_synthetic": True} if settings.AI_ALLOW_SYNTHETIC_MODELS else {}
        predictor: PredictorProtocol = loader(revisions, cache_dir=Path(settings.MODEL_CACHE_DIR), **options)
    except Exception as exc:
        return None, f"Model loading failed: {type(exc).__name__}"
    return predictor, None


def _require_enabled_component(predictor: PredictorProtocol) -> tuple[PredictorProtocol | None, str | None]:
    """A loader returns a predictor even when every component fell back to rules. Serve it as a model only when
    at least one component reports source "model"; otherwise report why each one was disabled."""
    info = predictor.info()
    if any(value == "model" for key, value in info.items() if key.endswith("_source")):
        return predictor, None
    reasons = [str(info[key]) for key in info if key.endswith("_reason") and info[key]]
    return None, "No model component enabled: " + ("; ".join(reasons) or "none reported")


def build(backend: str, revisions: dict[str, Any]) -> Runtime:
    rules = RulesPredictor()
    if backend != "model":
        return Runtime(backend="rules", rules=rules, model=None, model_error=None, revisions=revisions)
    model, error = _load_model(revisions)
    if model is not None and error is None:
        model, error = _require_enabled_component(model)
    if error is not None:
        logger.error("AI model backend unavailable, using rules: %s", error)
    return Runtime(backend="model", rules=rules, model=model, model_error=error, revisions=revisions)


def current() -> Runtime:
    existing = _state["runtime"]
    if existing is not None:
        return existing
    built = build(settings.AI_BACKEND, dict(settings.MODEL_REVISIONS))
    _state["runtime"] = built
    return built


def reset() -> None:
    _state["runtime"] = None
