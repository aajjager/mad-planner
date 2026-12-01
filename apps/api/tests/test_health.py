from fastapi.testclient import TestClient

from madplanner.api.routes.health import check_database_connection
from madplanner.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "madplanner-api",
        "database": "not_checked",
    }


def test_readiness_when_database_is_connected() -> None:
    app.dependency_overrides[check_database_connection] = lambda: True

    try:
        response = client.get("/api/v1/health/ready")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "madplanner-api",
        "database": "connected",
    }


def test_readiness_when_database_is_unavailable() -> None:
    app.dependency_overrides[check_database_connection] = lambda: False

    try:
        response = client.get("/api/v1/health/ready")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "service": "madplanner-api",
        "database": "unavailable",
    }


def test_implementation_automation_endpoints_are_retired() -> None:
    paths = client.get("/api/openapi.json").json()["paths"]

    assert not any(path.startswith("/api/v1/implementations") for path in paths)
    assert "get" in paths["/api/v1/auth/admin/feedback"]
    assert "patch" in paths["/api/v1/auth/admin/feedback/{feedback_id}"]
    assert client.get("/api/v1/implementations").status_code == 404
    assert client.post("/api/v1/implementations/worker/claim").status_code == 404
