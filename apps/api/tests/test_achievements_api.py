import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from madplanner.db.base import Base
from madplanner.db.session import get_session
from madplanner.main import app
from madplanner.models import Family, Recipe
from madplanner.services.achievements import IMPORT_TARGETS, rank_progress


@pytest.fixture
def accounts():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

    def override_session():
        with Session(engine, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    try:
        owner = TestClient(app)
        setup = owner.post("/api/v1/auth/setup", json={
            "email": "owner@example.com", "display_name": "Elena", "password": "achievement-test-123",
            "family_name": "First family", "include_starter_recipes": True,
        })
        assert setup.status_code == 201
        yield owner, engine
    finally:
        app.dependency_overrides.pop(get_session, None)
        engine.dispose()


def progress(client: TestClient) -> dict:
    response = client.get("/api/v1/achievements")
    assert response.status_code == 200
    return {(item["kind"], item["criterion"]): item for item in response.json()["progress"]}


def test_add_and_import_credit_all_matching_tracks_exactly_once(accounts):
    owner, _ = accounts
    payload = {
        "name": "Spanish rice supper", "cuisine": "Spanish", "recipe_types": ["Dinner"],
        "tags": ["Rice", "Dinner"], "ingredients": [{"raw_text": "200 g rice"}, {"raw_text": "2 potatoes"}],
        "source_url": "https://example.com/spanish-rice", "import_kind": "website", "request_id": "a" * 32,
    }
    created = owner.post("/api/v1/recipes", json=payload)
    assert created.status_code == 201
    same_source = owner.post("/api/v1/recipes", json={**payload, "request_id": "b" * 32, "source_url": payload["source_url"] + "#recipe"})
    assert same_source.json()["id"] == created.json()["id"]

    manual = {"name": "Family soup", "request_id": "c" * 32}
    first = owner.post("/api/v1/recipes", json=manual)
    retry = owner.post("/api/v1/recipes", json=manual)
    assert first.json()["id"] == retry.json()["id"]
    stats = progress(owner)
    assert stats["added", "all"]["count"] == 2
    for criterion in ("dinner", "spanish", "rice", "potatoes"):
        assert stats["added", criterion]["count"] == 1
    assert stats["added", "asian"]["count"] == 0
    assert stats["imported", "all"] == {"kind": "imported", "criterion": "all", "count": 1, "rank": 1, "next_target": 5}

    assert owner.delete(f"/api/v1/recipes/{first.json()['id']}").status_code == 204
    assert progress(owner)["added", "all"]["count"] == 2


def test_cooking_public_copy_is_idempotent_and_private_recipes_stay_private(accounts):
    owner, _ = accounts
    invitation = owner.post("/api/v1/auth/families/invitations", json={
        "family_name": "Other family", "email": "other@example.com",
    }).json()
    other = TestClient(app)
    assert other.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={
        "display_name": "Sam", "password": "achievement-test-456",
    }).status_code in (200, 201)
    recipe = owner.post("/api/v1/recipes", json={
        "name": "Rice", "recipe_types": ["Dinner"], "cuisine": "Español, Spanish",
        "ingredients": [{"raw_text": "2 dl ris"}],
    }).json()
    published_id = recipe["id"]
    copied = other.post(f"/api/v1/recipes/public/{published_id}/import")
    assert copied.status_code == 201
    assert other.post(f"/api/v1/recipes/public/{published_id}/import").status_code == 200
    copied_id = copied.json()["id"]

    assert other.put(f"/api/v1/recipes/{published_id}/cooked").json() == {"cooked": True}
    assert other.put(f"/api/v1/recipes/{copied_id}/cooked").json() == {"cooked": True}
    assert other.get(f"/api/v1/recipes/{copied_id}/cooked").json() == {"cooked": True}
    assert progress(owner)["cooked", "all"]["count"] == 0
    stats = progress(other)
    assert stats["imported", "all"]["count"] == stats["added", "dinner"]["count"] == 1
    for criterion in ("all", "spanish", "rice", "dinner"):
        assert stats["cooked", criterion]["count"] == 1
    assert owner.put(f"/api/v1/recipes/{copied_id}/cooked").status_code == 404
    assert TestClient(app).get("/api/v1/achievements").status_code == 401


def test_existing_saved_activity_credits_the_family_without_guessing_a_member(accounts):
    owner, engine = accounts
    with Session(engine) as session:
        family = session.query(Family).filter_by(name="First family").one()
        session.add_all([
            Recipe(name="Older recipe", family_id=family.id),
            Recipe(name="Older known community import", family_id=family.id, imported_from_recipe_id=200, is_public=False),
            Recipe(name="Older recipe with source link", family_id=family.id, source_url="https://example.com/recipe"),
        ])
        session.commit()
    assert progress(owner)["added", "all"]["count"] == 0
    family = owner.get("/api/v1/achievements").json()["families"][0]
    assert (family["name"], family["added"], family["imported"], family["cooked"]) == ("First family", 3, 1, 0)
    assert family["members"] == [{"id": 1, "name": "Elena", "added": 0, "imported": 0, "cooked": 0}]


@pytest.mark.parametrize("index, target", enumerate((1, 5, 10, 25, 50, 100, 200, 400, 650, 1000)))
def test_every_import_rank_threshold(index, target):
    before = rank_progress("imported", "all", target - 1, IMPORT_TARGETS)
    at = rank_progress("imported", "all", target, IMPORT_TARGETS)
    assert before.rank == index and before.next_target == target
    assert at.rank == index + 1
    assert at.next_target == (IMPORT_TARGETS[index + 1] if index + 1 < len(IMPORT_TARGETS) else None)


def test_award_headers_only_for_newly_crossed_thresholds(accounts):
    owner, _ = accounts
    payload = {"name": "Rice dinner", "recipe_types": ["Dinner"], "ingredients": [{"raw_text": "rice"}],
               "import_kind": "website"}
    first = owner.post("/api/v1/recipes", json={**payload, "source_url": "https://example.com/1"})
    assert first.status_code == 201
    celebration = json.loads(first.headers["X-Achievement-Celebration"])
    assert celebration["user_id"] == 1
    assert {(b["kind"], b["criterion"], b["rank"]) for b in celebration["badges"]} == {
        ("added", "all", 1), ("added", "dinner", 1), ("added", "rice", 1), ("imported", "all", 1),
    }
    retry = owner.post("/api/v1/recipes", json={**payload, "source_url": "https://example.com/1#retry"})
    assert "X-Achievement-Celebration" not in retry.headers
    for i in range(2, 5):
        saved = owner.post("/api/v1/recipes", json={**payload, "source_url": f"https://example.com/{i}"})
        assert saved.status_code == 201
        assert "X-Achievement-Celebration" not in saved.headers
    fifth = owner.post("/api/v1/recipes", json={**payload, "source_url": "https://example.com/5"})
    badges = json.loads(fifth.headers["X-Achievement-Celebration"])["badges"]
    assert all(badge["count"] == 5 and badge["rank"] == 2 for badge in badges)
    assert len(badges) == 4
    recipe_id = first.json()["id"]
    cooked = owner.put(f"/api/v1/recipes/{recipe_id}/cooked")
    assert {(b["kind"], b["criterion"]) for b in json.loads(cooked.headers["X-Achievement-Celebration"])["badges"]} == {
        ("cooked", "all"), ("cooked", "dinner"), ("cooked", "rice"),
    }
    assert "X-Achievement-Celebration" not in owner.put(f"/api/v1/recipes/{recipe_id}/cooked").headers
    assert "X-Achievement-Celebration" not in owner.get("/api/v1/achievements").headers


def test_leaderboards_filter_criteria_and_sort_individuals_without_recipe_details(accounts):
    owner, engine = accounts
    invitation = owner.post("/api/v1/auth/families/invitations", json={
        "family_name": "Other family", "email": "other@example.com",
    }).json()
    other = TestClient(app)
    other.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={
        "display_name": "Sam", "password": "achievement-test-456",
    })
    def add(client, name, cuisine):
        response = client.post("/api/v1/recipes", json={"name": name, "cuisine": cuisine, "recipe_types": ["Dinner"], "ingredients": [{"raw_text": "rice"}]})
        assert response.status_code == 201
        return response.json()["id"]

    first = add(owner, "First Spanish dinner", "Spanish")
    add(owner, "Italian dinner", "Italian")
    public_copy = other.post(f"/api/v1/recipes/public/{first}/import")
    assert public_copy.status_code == 201
    assert "X-Achievement-Celebration" in public_copy.headers
    assert "X-Achievement-Celebration" not in other.post(f"/api/v1/recipes/public/{first}/import").headers
    second = add(other, "Second Spanish dinner", "Spanish")
    other.put(f"/api/v1/recipes/{second}/cooked")

    def board(kind, criterion):
        response = owner.get("/api/v1/achievements/leaderboard", params={"kind": kind, "criterion": criterion})
        assert response.status_code == 200
        return response.json()

    spanish = board("added", "spanish")
    assert [(m["name"], m["count"], m["rank"]) for m in spanish["members"]] == [("Sam", 2, 1), ("Elena", 1, 1)]
    assert [(f["name"], f["count"]) for f in spanish["families"]] == [("Other family", 2), ("First family", 1)]
    assert spanish["members"][0]["family_names"] == ["Other family"]
    assert [(m["name"], m["count"]) for m in spanish["families"][0]["members"]] == [("Sam", 2)]
    assert "Second Spanish dinner" not in json.dumps(spanish)
    assert board("cooked", "rice")["members"][0]["count"] == 1
    assert board("imported", "all")["members"][0]["count"] == 1
    assert board("added", "italian")["members"][0]["name"] == "Elena"
    with Session(engine) as session:
        family = session.query(Family).filter_by(name="First family").one()
        session.add(Recipe(name="Older Spanish dish", cuisine="Spanish", family_id=family.id))
        session.commit()
    assert next(f for f in board("added", "all")["families"] if f["name"] == "First family")["count"] == 3
    assert next(f for f in board("added", "spanish")["families"] if f["name"] == "First family")["count"] == 1
    assert owner.get("/api/v1/achievements/leaderboard?kind=imported&criterion=rice").status_code == 422
    assert TestClient(app).get("/api/v1/achievements/leaderboard").status_code == 401
