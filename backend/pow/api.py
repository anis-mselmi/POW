from ninja import NinjaAPI

from .health import router as health_router

api = NinjaAPI(
    title="POW API",
    version="2.0.0",
    urls_namespace="pow-api",
    docs_url="/docs",
    openapi_url="/openapi.json",
)

api.add_router("/health", health_router)
