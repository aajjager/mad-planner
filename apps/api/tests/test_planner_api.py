from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from madplanner.db.base import Base
from madplanner.db.session import get_session
from madplanner.main import app
from madplanner.models import Recipe


@pytest.fixture
def client() -> TestClient:
    engine = create_engine("sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(Recipe(name="Monday pasta", servings=4))
        session.commit()

    def override_session():
        with Session(engine, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    try:
        test_client = TestClient(app)
        setup = test_client.post("/api/v1/auth/setup", json={"email": "owner@example.com", "display_name": "Owner", "password": "test-password-123", "family_name": "Test family"})
        assert setup.status_code == 201
        yield test_client
    finally:
        app.dependency_overrides.clear()


def test_assign_replace_and_remove_planned_meal(client: TestClient) -> None:
    recipes = client.get("/api/v1/recipes").json()
    recipe_id = recipes[0]["id"]

    assigned = client.put(
        "/api/v1/meal-plans/2026-08-19/dinner",
        json={"recipe_id": recipe_id, "servings": "4", "notes": "Make extra"},
    )
    assert assigned.status_code == 200
    assert assigned.json()["recipe"]["name"] == "Monday pasta"
    assert assigned.json()["meal_type"] == "dinner"

    replaced = client.put(
        "/api/v1/meal-plans/2026-08-19/dinner",
        json={"recipe_id": recipe_id, "servings": "2"},
    )
    assert replaced.status_code == 200
    assert replaced.json()["servings"] == "2"

    assert client.delete("/api/v1/meal-plans/2026-08-19/dinner").status_code == 204
    assert client.delete("/api/v1/meal-plans/2026-08-19/dinner").status_code == 404


def test_allergen_exclusions_apply_to_all_planner_variants_without_removing_existing_meals(client: TestClient) -> None:
    def create(name: str, ingredient: str, minutes: int) -> int:
        response = client.post("/api/v1/recipes", json={
            "name": name, "ingredients": [{"raw_text": ingredient}], "instructions": [{"text": "Cook"}],
            "meal_types": ["dinner"], "total_time_minutes": minutes, "servings": 6,
        })
        assert response.status_code == 201
        return response.json()["id"]

    starter = client.get("/api/v1/recipes").json()[0]["id"]
    assert client.delete(f"/api/v1/recipes/{starter}").status_code == 204
    creamy_id = create("Cream pasta", "milk", 10)
    rice_id = create("Sesame rice", "sesame seeds", 40)
    assigned = client.put("/api/v1/meal-plans/2026-08-19/dinner", json={"recipe_id": creamy_id})
    assert assigned.json()["recipe"]["detected_allergens"] == ["milk"]
    params = {"week_start": "2026-08-17"}
    endpoint = "/api/v1/meal-plans/week/suggestions"
    preferences = {"meal_types": ["dinner"], "excluded_allergens": ["milk"], "max_cooking_time_minutes": 20}
    filtered = client.post(endpoint, params=params, json=preferences)
    assert filtered.status_code == 200
    for option in filtered.json()["options"]:
        assert option["suggestions"]
        for item in option["suggestions"]:
            assert item["recipe"]["id"] == rice_id
            assert item["recipe"]["detected_allergens"] == ["sesame"]
            assert item["meal_date"] != "2026-08-19"
    empty = client.post(endpoint, params=params, json={**preferences, "excluded_allergens": ["milk", "sesame"]})
    assert all(not option["suggestions"] for option in empty.json()["options"])
    assert client.get("/api/v1/meal-plans/week", params=params).json()["entries"][0]["recipe"]["id"] == creamy_id


def test_week_is_normalized_to_monday_and_includes_entries(client: TestClient) -> None:
    recipe_id = client.get("/api/v1/recipes").json()[0]["id"]
    client.put("/api/v1/meal-plans/2026-08-19/lunch", json={"recipe_id": recipe_id})

    response = client.get("/api/v1/meal-plans/week", params={"week_start": date(2026, 8, 19).isoformat()})

    assert response.status_code == 200
    assert response.json()["week_start"] == "2026-08-17"
    assert response.json()["week_end"] == "2026-08-23"
    assert len(response.json()["entries"]) == 1
    assert response.json()["exclusions"] == []


def test_excluded_slot_replaces_a_meal_and_can_be_restored(client: TestClient) -> None:
    recipe_id = client.get("/api/v1/recipes").json()[0]["id"]
    client.put("/api/v1/meal-plans/2026-08-19/dinner", json={"recipe_id": recipe_id})

    excluded = client.put("/api/v1/meal-plans/2026-08-19/dinner/excluded")
    assert excluded.status_code == 200
    assert excluded.json() == {"meal_date": "2026-08-19", "meal_type": "dinner"}
    week = client.get("/api/v1/meal-plans/week", params={"week_start": "2026-08-17"}).json()
    assert week["entries"] == []
    assert week["exclusions"] == [{"meal_date": "2026-08-19", "meal_type": "dinner"}]

    assert client.delete("/api/v1/meal-plans/2026-08-19/dinner/excluded").status_code == 204
    assert client.get("/api/v1/meal-plans/week", params={"week_start": "2026-08-17"}).json()["exclusions"] == []


def test_assigning_recipe_clears_an_excluded_slot(client: TestClient) -> None:
    recipe_id = client.get("/api/v1/recipes").json()[0]["id"]
    client.put("/api/v1/meal-plans/2026-08-19/dinner/excluded")

    assert client.put("/api/v1/meal-plans/2026-08-19/dinner", json={"recipe_id": recipe_id}).status_code == 200
    assert client.get("/api/v1/meal-plans/week", params={"week_start": "2026-08-17"}).json()["exclusions"] == []


def test_assign_rejects_unknown_recipe(client: TestClient) -> None:
    response = client.put("/api/v1/meal-plans/2026-08-19/dinner", json={"recipe_id": 999})

    assert response.status_code == 404


def test_plan_reminder_reports_incomplete_upcoming_week(client: TestClient) -> None:
    response = client.get("/api/v1/meal-plans/reminders")

    assert response.status_code == 200
    assert response.json()["enabled"] is True
    assert len(response.json()["weeks"]) == 1
    assert response.json()["weeks"][0]["missing_slots"] == 21


def test_personal_meal_plan_reminders_can_be_disabled_and_restored(client: TestClient) -> None:
    preferences = "/api/v1/auth/me/preferences"
    reminders = "/api/v1/meal-plans/reminders"
    family_settings = "/api/v1/auth/family/settings"

    updated = client.patch(preferences, json={"meal_plan_reminders_enabled": False})
    assert updated.status_code == 200
    assert client.get("/api/v1/auth/me").json()["meal_plan_reminders_enabled"] is False
    assert client.get(family_settings).json()["plan_reminders_enabled"] is True
    assert client.get(reminders).json() == {"enabled": False, "weeks": []}

    assert client.patch(preferences, json={"meal_plan_reminders_enabled": True}).status_code == 200
    assert client.get(reminders).json()["weeks"]
    settings = client.get(family_settings).json()
    assert client.put(family_settings, json={**settings, "plan_reminders_enabled": False}).status_code == 200
    assert client.get(reminders).json() == {"enabled": False, "weeks": []}


def test_plan_next_day_lunch_as_leftovers(client: TestClient) -> None:
    recipe_id = client.get("/api/v1/recipes").json()[0]["id"]
    source = client.put("/api/v1/meal-plans/2026-08-19/dinner", json={"recipe_id": recipe_id}).json()

    response = client.post("/api/v1/meal-plans/2026-08-19/dinner/leftovers")

    assert response.status_code == 200
    assert response.json()["meal_date"] == "2026-08-20"
    assert response.json()["meal_type"] == "lunch"
    assert response.json()["is_leftover"] is True
    assert response.json()["source_entry_id"] == source["id"]
    assert response.json()["recipe"]["id"] == recipe_id


def test_plan_next_day_same_meal_from_extra_portions(client: TestClient) -> None:
    recipe_id = client.get("/api/v1/recipes").json()[0]["id"]
    source = client.put("/api/v1/meal-plans/2026-08-19/dinner", json={"recipe_id": recipe_id}).json()

    response = client.post(
        "/api/v1/meal-plans/2026-08-19/dinner/leftovers",
        params={"target_date": "2026-08-20", "target_meal_type": "dinner"},
    )

    assert response.status_code == 200
    assert response.json()["meal_date"] == "2026-08-20"
    assert response.json()["meal_type"] == "dinner"
    assert response.json()["servings"] == "2.00"
    assert response.json()["is_leftover"] is True
    assert response.json()["source_entry_id"] == source["id"]


def test_smart_plan_reuses_four_servings_for_two_people_on_consecutive_days(client: TestClient) -> None:
    recipe = client.post("/api/v1/recipes", json={"name": "Family casserole", "servings": "4", "tags": ["Casserole"], "meal_types": ["dinner"]}).json()

    response = client.post(
        "/api/v1/meal-plans/week/suggestions",
        params={"week_start": "2026-08-17"},
        json={"meal_types": ["dinner"], "preferred_tags": ["Casserole"], "include_leftover_lunches": True},
    )

    dinners = [item for item in response.json()["options"][0]["suggestions"] if item["meal_type"] == "dinner"]
    assert response.status_code == 200
    assert dinners[0]["recipe"]["id"] == recipe["id"]
    assert dinners[1]["recipe"]["id"] == recipe["id"]
    assert dinners[1]["is_leftover"] is True
    assert dinners[1]["source_date"] == dinners[0]["meal_date"]
    assert dinners[1]["source_meal_type"] == "dinner"


def test_suggest_week_returns_reviewable_varied_dinners_and_leftovers(client: TestClient) -> None:
    client.post("/api/v1/recipes", json={"name": "Quick curry", "category": "Aftensmad", "tags": ["Quick"], "meal_types": ["dinner"], "servings": "4", "total_time_minutes": 25, "ingredients": [{"raw_text": "1 stk. løg"}]})
    client.post("/api/v1/recipes", json={"name": "Slow stew", "category": "Aftensmad", "total_time_minutes": 120, "ingredients": [{"raw_text": "1 stk. løg"}]})
    client.post("/api/v1/recipes", json={"name": "Quick porridge", "tags": ["Quick"], "meal_types": ["breakfast"], "total_time_minutes": 10})

    response = client.post(
        "/api/v1/meal-plans/week/suggestions",
        params={"week_start": "2026-08-17"},
        json={"meal_types": ["dinner"], "preferred_tags": ["Quick"], "max_cooking_time_minutes": 30, "include_leftover_lunches": True},
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["options"]) == 3
    dinners = [item for item in payload["options"][0]["suggestions"] if item["meal_type"] == "dinner"]
    leftovers = [item for item in payload["options"][0]["suggestions"] if item["is_leftover"]]
    assert len(dinners) == 7
    assert leftovers
    assert {item["recipe"]["name"] for item in dinners} == {"Quick curry"}
    assert all("quick" in " ".join(item["reasons"]).lower() for item in dinners)
    assert client.get("/api/v1/meal-plans/week", params={"week_start": "2026-08-17"}).json()["entries"] == []


def test_suggestions_skip_excluded_slots(client: TestClient) -> None:
    client.post("/api/v1/recipes", json={"name": "Dinner", "meal_types": ["dinner"]})
    client.put("/api/v1/meal-plans/2026-08-19/dinner/excluded")

    response = client.post("/api/v1/meal-plans/week/suggestions", params={"week_start": "2026-08-17"}, json={"meal_types": ["dinner"], "include_leftover_lunches": False})

    assert response.status_code == 200
    assert all(not any(item["meal_date"] == "2026-08-19" and item["meal_type"] == "dinner" for item in option["suggestions"]) for option in response.json()["options"])


def test_suggestions_return_three_different_review_options(client: TestClient) -> None:
    for name, cuisine, tag in [
        ("Mexican bowls", "Mexican", "Quick"),
        ("Summer salad", "Danish", "Summer"),
        ("Fish tacos", "Mexican", "Fish"),
        ("Vegetable soup", "Dutch", "Winter"),
    ]:
        client.post("/api/v1/recipes", json={"name": name, "cuisine": cuisine, "tags": [tag], "meal_types": ["dinner"], "total_time_minutes": 30})

    response = client.post(
        "/api/v1/meal-plans/week/suggestions",
        params={"week_start": "2026-08-17"},
        json={"meal_types": ["dinner"], "preferred_tags": ["Mexican", "Quick"], "max_cooking_time_minutes": 45, "include_leftover_lunches": False},
    )

    assert response.status_code == 200
    options = response.json()["options"]
    assert [option["id"] for option in options] == ["option-1", "option-2", "option-3"]
    sequences = [tuple(item["recipe"]["id"] for item in option["suggestions"]) for option in options]
    assert len(set(sequences)) == 3


def test_suggestions_match_main_ingredient_preferences(client: TestClient) -> None:
    rice = client.post("/api/v1/recipes", json={"name": "Rice bowl", "meal_types": ["dinner"], "ingredients": [{"raw_text": "200 g ris", "ingredient_name": "ris"}]}).json()
    client.post("/api/v1/recipes", json={"name": "Pasta bowl", "meal_types": ["dinner"], "ingredients": [{"raw_text": "200 g pasta", "ingredient_name": "pasta"}]})

    response = client.post(
        "/api/v1/meal-plans/week/suggestions",
        params={"week_start": "2026-08-17"},
        json={"meal_types": ["dinner"], "preferred_tags": ["ris"], "include_leftover_lunches": False},
    )

    assert response.status_code == 200
    first_meal = next(item for item in response.json()["options"][0]["suggestions"] if item["meal_type"] == "dinner")
    assert first_meal["recipe"]["id"] == rice["id"]
    assert "ris" in " ".join(first_meal["reasons"]).lower()


@pytest.mark.parametrize("week", ["2026-11-02", "2027-03-17"])
def test_suggestions_prioritize_selected_meal_names_without_changing_plan(client: TestClient, week: str) -> None:
    burger = client.post("/api/v1/recipes", json={"name": "Smoky Burger with crispy onions", "meal_types": ["dinner"], "ingredients": [{"raw_text": "200 g beef"}]}).json()
    existing = client.get("/api/v1/recipes").json()[0]
    client.put(f"/api/v1/meal-plans/{week}/dinner", json={"recipe_id": existing["id"]})
    before = client.get("/api/v1/meal-plans/week", params={"week_start": week}).json()
    response = client.post("/api/v1/meal-plans/week/suggestions", params={"week_start": week}, json={"meal_types": ["dinner"], "preferred_tags": [burger["name"]], "include_leftover_lunches": False})
    assert response.status_code == 200
    for option in response.json()["options"]:
        first = next(item for item in option["suggestions"] if item["meal_type"] == "dinner")
        assert first["recipe"]["id"] == burger["id"]
        assert burger["name"].casefold() in " ".join(first["reasons"])
        assert all((item["meal_date"], item["meal_type"]) != (week, "dinner") for item in option["suggestions"])
    assert client.get("/api/v1/meal-plans/week", params={"week_start": week}).json() == before
