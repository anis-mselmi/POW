from django.db import connection
from django.http import HttpRequest
from ninja import Router
from ninja.responses import Response
from pydantic import BaseModel

router = Router(tags=["health"])


class HealthOut(BaseModel):
    status: str
    version: str


class ReadinessOut(BaseModel):
    status: str
    database: str


VERSION = "2.0.0"


@router.get("", response={200: HealthOut}, summary="Liveness probe")
def health(request: HttpRequest) -> HealthOut:
    return HealthOut(status="ok", version=VERSION)


@router.get("/ready", response={200: ReadinessOut, 503: ReadinessOut}, summary="Readiness probe with database check")
def ready(request: HttpRequest) -> Response:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception:
        return Response(ReadinessOut(status="unavailable", database="down").model_dump(), status=503)
    return Response(ReadinessOut(status="ok", database="up").model_dump(), status=200)
