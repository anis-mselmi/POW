from unittest.mock import MagicMock, patch

from ninja.testing import TestClient

from pow.api import api

client = TestClient(api)


def test_liveness_reports_ok() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "2.0.0"}


def test_readiness_reports_503_when_database_is_down() -> None:
    broken = MagicMock()
    broken.__enter__.side_effect = RuntimeError("connection refused")
    with patch("pow.health.connection") as connection:
        connection.cursor.return_value = broken
        response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "down"}


def test_openapi_schema_is_served() -> None:
    schema = api.get_openapi_schema()
    assert schema["info"]["title"] == "POW API"
    assert "/api/health" in schema["paths"]
    assert "/api/health/ready" in schema["paths"]
