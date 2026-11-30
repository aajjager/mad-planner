import base64
from io import BytesIO

import httpx
import pytest
from cryptography.fernet import Fernet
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
from madplanner.models.account import User
from madplanner.models.instance import InstanceSecret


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
        assert b'name="model"\r\n\r\ngpt-image-2.5-sunburst' in body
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


@pytest.mark.parametrize(("status", "upstream", "expected"), [
    (401, "invalid_api_key", "invalid_key"),
    (404, "model_not_found", "model_access"),
    (403, None, "model_access"),
    (429, "project_spend_limit_exceeded", "billing_limit"),
    (400, "billing_hard_limit_reached", "billing_limit"),
    (429, "rate_limit_exceeded", "rate_limit"),
    (500, None, "generation_failed"),
])
def test_reports_safe_provider_errors(photo_client, monkeypatch, caplog, status, upstream, expected):
    client, _ = photo_client
    monkeypatch.setattr(get_settings(), "openai_api_key", SecretStr("test-key"))
    async_client = httpx.AsyncClient
    transport = httpx.MockTransport(lambda _: httpx.Response(
        status, json={"error": {"code": upstream, "message": "Provider-specific secret text"}},
    ))
    monkeypatch.setattr("madplanner.services.recipe_photos.httpx.AsyncClient",
                        lambda **kwargs: async_client(transport=transport, **kwargs))
    response = client.post("/api/v1/recipe-photos/variants", content=image_bytes(),
                           headers={"Content-Type": "image/png"})
    assert response.json() == {"error": expected}
    assert "Provider-specific secret text" not in caplog.text
    assert "test-key" not in caplog.text


def test_admin_key_is_encrypted_write_only_and_used_for_photo_generation(photo_client, monkeypatch):
    client, engine = photo_client
    settings = get_settings()
    master_key = Fernet.generate_key()
    monkeypatch.setattr(settings, "mfa_encryption_key", SecretStr(master_key.decode()))
    monkeypatch.setattr(settings, "openai_api_key", SecretStr("environment-key"))
    url = "/api/v1/admin/openai"
    assert client.get(url).json() == {"source": "environment", "can_save": True}

    for key in ("instance-key-one", "instance-key-two"):
        response = client.put(url, json={"key": key})
        assert response.json() == {"source": "saved", "can_save": True}
        assert response.headers["Cache-Control"] == "no-store"
        assert key not in response.text
    response = client.get(url)
    assert response.json() == {"source": "saved", "can_save": True}
    assert "instance-key-two" not in response.text
    with Session(engine) as db:
        row = db.scalars(select(InstanceSecret)).one()
        assert "instance-key" not in row.encrypted_value
        assert Fernet(master_key).decrypt(row.encrypted_value.encode()) == b"instance-key-two"

    seen = []
    async def generate(key, _):
        seen.append(key)
        return ["one", "two", "three", "four"]

    monkeypatch.setattr("madplanner.api.routes.recipe_photos.generate_recipe_photo_variants", generate)
    assert client.get("/api/v1/recipe-photos/options").json() == {"ai_available": True}
    response = client.post("/api/v1/recipe-photos/variants", content=image_bytes(),
                           headers={"Content-Type": "image/png"})
    assert response.json() == {"variants": ["one", "two", "three", "four"]}
    assert seen == ["instance-key-two"]
    assert client.delete(url).json() == {"source": "environment", "can_save": True}
    with Session(engine) as db:
        assert db.scalars(select(InstanceSecret)).first() is None


def test_key_management_requires_system_admin_and_valid_encryption(photo_client, monkeypatch):
    client, engine = photo_client
    settings = get_settings()
    monkeypatch.setattr(settings, "mfa_encryption_key", SecretStr("not-fernet"))
    url = "/api/v1/admin/openai"
    assert client.get(url).json() == {"source": "none", "can_save": False}
    assert client.put(url, json={"key": "test-key"}).status_code == 503
    monkeypatch.setattr(settings, "mfa_encryption_key", SecretStr(Fernet.generate_key().decode()))
    response = client.put(url, json={"key": {"not-a-string": "do-not-return"}})
    assert response.status_code == 422
    assert "do-not-return" not in response.text

    assert client.put(url, json={"key": "stored-test-key"}).status_code == 200
    monkeypatch.setattr(settings, "mfa_encryption_key", SecretStr(Fernet.generate_key().decode()))
    monkeypatch.setattr(settings, "openai_api_key", SecretStr("environment-key"))
    assert client.get(url).json() == {"source": "unreadable", "can_save": True}
    assert client.get("/api/v1/recipe-photos/options").json() == {"ai_available": False}
    with Session(engine) as db:
        db.scalars(select(User)).one().is_system_admin = False
        db.commit()
    assert client.get(url).status_code == 403
    assert client.put(url, json={"key": "not-permitted"}).status_code == 403
    assert client.delete(url).status_code == 403
    assert TestClient(app).get(url).status_code == 401
