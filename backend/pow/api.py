from django.conf import settings
from django.http import HttpRequest, JsonResponse
from ninja import NinjaAPI
from ninja.errors import ValidationError

from accounts.api import router as auth_router
from accounts.portfolio_api import applications_router as my_applications_router
from accounts.portfolio_api import portfolio_router
from accounts.profile_api import router as engineer_router
from ai.api import candidates_router, draft_router, info_router, matches_router, skills_router
from certificates.api import (
    certificate_router,
    me_router,
    verify_router,
)
from certificates.api import (
    reviewer_router as certificate_reviewer_router,
)
from challenges.api import companies_router as public_companies_router
from challenges.api import router as challenges_router
from challenges.company_api import overview_router as company_overview_router
from challenges.company_api import router as company_challenges_router
from companies.admin_api import router as admin_router
from companies.api import download_router
from companies.api import router as company_router
from core.csrf import require_csrf
from core.errors import ApiError, handle_api_error
from integrations.api import router as integrations_router
from moderation.api import admin_router as moderation_admin_router
from moderation.api import router as moderation_router
from notifications.api import router as notifications_router
from quizzes.api import attempts_router as quiz_attempts_router
from quizzes.api import banks_router as quiz_banks_router
from quizzes.api import router as quiz_router
from recruitment.api import engineer_router as recruitment_engineer_router
from recruitment.api import invitation_router
from recruitment.api import router as recruitment_router
from submissions.api import reviewer_router as submissions_reviewer_router
from submissions.api import workspace_router

from .health import router as health_router

api = NinjaAPI(
    title="POW API",
    version="2.0.0",
    urls_namespace="pow-api",
    docs_url="/docs" if settings.DEBUG else None,
    openapi_url="/openapi.json",
    auth=require_csrf,
)


def handle_validation_error(request: HttpRequest, exc: object) -> JsonResponse:
    if not isinstance(exc, ValidationError):
        raise TypeError("handle_validation_error received a non-validation exception")
    first = exc.errors[0] if exc.errors else {}
    loc = [str(part) for part in first.get("loc", []) if part not in ("body", "query", "path", "form", "payload")]
    field = ".".join(loc)
    message = str(first.get("msg", "Invalid request"))
    text = f"{field}: {message}" if field else message
    return JsonResponse({"error": "validation", "message": text}, status=400)


api.add_exception_handler(ApiError, handle_api_error)
api.add_exception_handler(ValidationError, handle_validation_error)

api.add_router("/health", health_router)
api.add_router("/auth", auth_router)
api.add_router("/engineer", engineer_router)
api.add_router("/challenges", challenges_router)
api.add_router("/challenges", quiz_router)
api.add_router("/quiz-attempts", quiz_attempts_router)
api.add_router("/quizzes", quiz_banks_router)
api.add_router("/me", my_applications_router)
api.add_router("/engineers", portfolio_router)
api.add_router("/company/challenges", company_challenges_router)
api.add_router("/company", company_overview_router)
api.add_router("/challenges", workspace_router)
api.add_router("/reviewer", submissions_reviewer_router)
api.add_router("/reviewer", certificate_reviewer_router)
api.add_router("/certificates", certificate_router)
api.add_router("/me", me_router)
api.add_router("/verify", verify_router)
api.add_router("/recruiter", recruitment_router)
api.add_router("/me", recruitment_engineer_router)
api.add_router("/invitations", invitation_router)
api.add_router("/notifications", notifications_router)
api.add_router("/matches", matches_router)
api.add_router("/challenges", candidates_router)
api.add_router("/submissions", draft_router)
api.add_router("/me", skills_router)
api.add_router("/ai", info_router)
api.add_router("/fraud", moderation_router)
api.add_router("/admin", moderation_admin_router)
api.add_router("/company", company_router)
api.add_router("/companies", public_companies_router)
api.add_router("/evidence", download_router)
api.add_router("/integrations", integrations_router)
api.add_router("/admin", admin_router)
