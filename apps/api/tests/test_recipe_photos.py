import base64
from io import BytesIO

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import SecretStr
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from madplanner.core.config import get_settings
from madplanner.db.base import Base
from madplanner.db.session import get_session
from madplanner.main import app
from madplanner.models import FamilyMembership


@pytest.fixture
def photo_client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

    def db_session():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    monkeypatch.setattr(get_settings(), "openai_api_key", None)
    app.dependency_overrides[get_session] = db_session
    client = TestClient(app)
    client.post("/api/v1/auth/setup", json={"email": "photo@example.com", "display_name": "Owner",
                                          "family_name": "Test", "password": "photo-test-password"})
    try:
        yield client, engine
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def image_bytes(image_format="PNG", size=(30, 20), color="green"):
    output = BytesIO()
    Image.new("RGB", size, color).save(output, format=image_format)
    return output.getvalue()


def test_available_only_for_editors_and_a_configured_key(photo_client, monkeypatch):
    client, engine = photo_client
    assert client.get("/api/v1/recipe-photos/options").json() == {"ai_available": False}
    assert client.post("/api/v1/recipe-photos/variants", content=image_bytes(),
                       headers={"Content-Type": "image/png"}).status_code == 503
    monkeypatch.setattr(get_settings(), "openai_api_key", SecretStr("test-key"))
    assert client.get("/api/v1/recipe-photos/options").json() == {"ai_available": True}
    assert client.post("/api/v1/recipe-photos/variants", content=b"garbage",
                       headers={"Content-Type": "image/png"}).status_code == 422
    assert TestClient(app).get("/api/v1/recipe-photos/options").status_code == 401
    with Session(engine) as db:
        db.scalar(select(FamilyMembership)).role = "viewer"
        db.commit()
    assert client.get("/api/v1/recipe-photos/options").status_code == 403


def test_sends_one_prepared_photo_and_returns_four_variants(photo_client, monkeypatch):
    client, _ = photo_client
    monkeypatch.setattr(get_settings(), "openai_api_key", SecretStr("test-key"))
    variants = [base64.b64encode(image_bytes("JPEG", color=color)).decode() for color in ("red", "teal", "orange", "green")]
    requests = []

    def image_edit(request):
        assert str(request.url) == "https://api.openai.com/v1/images/edits"
        assert request.headers["Authorization"] == "Bearer test-key"
        body = request.read()
        assert b'name="model"\r\n\r\nchatgpt-image-latest' in body
        assert b'name="n"\r\n\r\n4' in body
        start = body.index(b"\xff\xd8\xff")
        end = body.index(b"\xff\xd9", start) + 2
        with Image.open(BytesIO(body[start:end])) as photo:
            assert photo.size == (1600, 720)
        requests.append(request)
        return httpx.Response(200, json={"data": [{"b64_json": variant} for variant in variants]})

    async_client = httpx.AsyncClient
    monkeypatch.setattr("madplanner.services.recipe_photos.httpx.AsyncClient",
                        lambda **kwargs: async_client(transport=httpx.MockTransport(image_edit), **kwargs))
    response = client.post("/api/v1/recipe-photos/variants", content=image_bytes(size=(2000, 900)),
                           headers={"Content-Type": "image/png"})
    assert response.json() == {"variants": variants}
    assert response.headers["Cache-Control"] == "no-store, no-transform"
    assert len(requests) == 1


def test_provider_error_leaves_recipe_photo_untouched(photo_client, monkeypatch):
    client, _ = photo_client
    monkeypatch.setattr(get_settings(), "openai_api_key", SecretStr("test-key"))

    async def unavailable(*_):
        raise RuntimeError("Private provider detail")

    monkeypatch.setattr("madplanner.api.routes.recipe_photos.generate_recipe_photo_variants", unavailable)
    response = client.post("/api/v1/recipe-photos/variants", content=image_bytes(),
                           headers={"Content-Type": "image/png"})
    assert response.json() == {"error": "generation_failed"}
