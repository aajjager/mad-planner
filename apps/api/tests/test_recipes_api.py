from datetime import date

import pytest
from fastapi.testclient import TestClient

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from madplanner.db.base import Base
from madplanner.db.session import get_session
from madplanner.main import app
from madplanner.models import Family, MealPlanEntry, MealType, RecipeShare


@pytest.fixture
def client() -> TestClient:
    engine = create_engine("sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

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


def test_edit_preserves_media_nutrition_rating_and_identity(client: TestClient) -> None:
    payload = {"name": "Original", "image_url": "https://example.com/photo.jpg", "nutrition": {"calories": "250 kcal"}, "ingredients": [{"raw_text": "2 onions", "ingredient_name": "onion", "quantity": "2", "quantity_max": "3", "preparation": "diced", "notes": "optional"}], "instructions": [{"text": "Cook"}]}
    original = client.post("/api/v1/recipes", json=payload).json()
    recipe_id = original["id"]
    client.put(f"/api/v1/recipes/{recipe_id}/rating", json={"rating": 5})
    client.put(f"/api/v1/recipes/{recipe_id}/visibility", json={"is_public": True})
    payload.pop("image_url")
    payload.pop("nutrition")
    payload["name"] = "Edited"
    result = client.put(f"/api/v1/recipes/{recipe_id}", json=payload)
    assert result.status_code == 200
    updated = result.json()
    assert updated["id"] == recipe_id
    assert updated["created_at"] == original["created_at"]
    assert updated["image_url"] == original["image_url"]
    assert updated["nutrition"] == original["nutrition"]
    assert updated["my_rating"] == 5
    assert updated["is_public"] is True
    assert updated["ingredients"][0]["quantity_max"] == original["ingredients"][0]["quantity_max"]
    assert updated["ingredients"][0]["preparation"] == "diced"
    assert updated["ingredients"][0]["notes"] == "optional"


def test_recipe_crud(client: TestClient) -> None:
    payload = {
        "name": "Onion soup", "servings": "4", "cuisine": "French", "tags": ["Dinner", "Comfort food", "dinner"], "meal_types": ["lunch", "dinner"],
        "ingredients": [{"raw_text": "2 large onions, sliced", "ingredient_name": "Onion", "quantity": "2", "unit": {"name": "piece", "symbol": "pc", "dimension": "count"}, "preparation": "sliced"}],
        "instructions": [{"text": "Slice the onions."}],
    }
    created = client.post("/api/v1/recipes", json=payload)
    assert created.status_code == 201
    recipe_id = created.json()["id"]
    assert created.json()["ingredients"][0]["ingredient_name"] == "Onion"
    assert created.json()["tags"] == ["Comfort food", "Dinner"]
    assert created.json()["meal_types"] == ["lunch", "dinner"]

    assert [item["name"] for item in client.get("/api/v1/recipes").json()] == ["Onion soup"]
    assert client.get(f"/api/v1/recipes/{recipe_id}").status_code == 200

    payload["name"] = "French onion soup"
    payload["instructions"] = [{"text": "Slice."}, {"text": "Simmer."}]
    replaced = client.put(f"/api/v1/recipes/{recipe_id}", json=payload)
    assert replaced.status_code == 200
    assert [step["position"] for step in replaced.json()["instructions"]] == [1, 2]

    classified = client.patch(f"/api/v1/recipes/{recipe_id}/meal-types", json={"meal_types": ["breakfast", "lunch"]})
    assert classified.status_code == 200
    assert classified.json()["meal_types"] == ["breakfast", "lunch"]

    tagged = client.patch(f"/api/v1/recipes/{recipe_id}/tags", json={"tags": ["Mexican", "potato", " mexican "]})
    assert tagged.status_code == 200
    assert tagged.json()["tags"] == ["Mexican", "potato"]
    assert client.get(f"/api/v1/recipes/{recipe_id}").json()["tags"] == ["Mexican", "potato"]

    rated = client.put(f"/api/v1/recipes/{recipe_id}/rating", json={"rating": 5})
    assert rated.status_code == 200
    assert rated.json()["my_rating"] == 5
    assert rated.json()["family_rating"] == 5
    assert rated.json()["rating_count"] == 1

    cleared = client.put(f"/api/v1/recipes/{recipe_id}/rating", json={"rating": None})
    assert cleared.status_code == 200
    assert cleared.json()["my_rating"] is None
    assert cleared.json()["family_rating"] is None

    assert client.delete(f"/api/v1/recipes/{recipe_id}").status_code == 204
    assert client.get(f"/api/v1/recipes/{recipe_id}").status_code == 404


def test_recipe_allergens_follow_saved_ingredients_in_both_collections(client: TestClient) -> None:
    payload = {"name": "Pancakes", "ingredients": [{"raw_text": "milk and eggs"}, {"raw_text": "hvedemel"}], "instructions": [{"text": "Mix"}]}
    created = client.post("/api/v1/recipes", json=payload)
    assert created.status_code == 201
    recipe_id = created.json()["id"]
    expected = ["gluten", "milk", "eggs"]
    assert created.json()["detected_allergens"] == expected
    for path in ("/api/v1/recipes", "/api/v1/recipes/public"):
        assert next(recipe for recipe in client.get(path).json() if recipe["id"] == recipe_id)["detected_allergens"] == expected
    payload["ingredients"] = [{"raw_text": "rice flour and almond milk"}]
    edited = client.put(f"/api/v1/recipes/{recipe_id}", json=payload)
    assert edited.json()["detected_allergens"] == ["nuts"]


def test_recipe_types_can_be_changed_without_rewriting_the_recipe(client: TestClient) -> None:
    created = client.post("/api/v1/recipes", json={
        "name": "Lemon cordial", "recipe_types": ["Dinner"], "meal_types": ["lunch"],
        "tags": ["Lemon"], "image_url": "https://example.com/photo.jpg",
        "ingredients": [{"raw_text": "2 lemons"}], "instructions": [{"text": "Juice the lemons."}],
    })
    assert created.status_code == 201
    recipe_url = f"/api/v1/recipes/{created.json()['id']}"
    original = client.get(recipe_url).json()

    changed = client.patch(f"{recipe_url}/recipe-types", json={"recipe_types": ["beverages", "Bake-off"]})
    assert changed.status_code == 200
    assert changed.json()["recipe_types"] == ["Bake-off", "Beverages"]
    for field in ("ingredients", "instructions", "tags", "image_url", "meal_types"):
        assert changed.json()[field] == original[field]

    invalid = client.patch(f"{recipe_url}/recipe-types", json={"recipe_types": ["Dinner", "Unknown type"]})
    assert invalid.status_code == 422
    assert client.get(recipe_url).json()["recipe_types"] == ["Bake-off", "Beverages"]

    cleared = client.patch(f"{recipe_url}/recipe-types", json={"recipe_types": []})
    assert cleared.status_code == 200
    assert client.get(recipe_url).json()["recipe_types"] == []


def test_recipe_validation_and_not_found(client: TestClient) -> None:
    invalid = client.post("/api/v1/recipes", json={"name": "Invalid", "ingredients": [{"raw_text": "2-1 onions", "quantity": "2", "quantity_max": "1"}]})
    assert invalid.status_code == 422
    assert client.get("/api/v1/recipes/999").status_code == 404
    assert client.put("/api/v1/recipes/999", json={"name": "Missing"}).status_code == 404
    assert client.delete("/api/v1/recipes/999").status_code == 404


def test_saved_html_instructions_are_readable_without_changing_storage(client: TestClient) -> None:
    from madplanner.models import RecipeInstruction

    raw = "<p>Heat <strong>oil</strong>.</p><p>Cook &amp; serve.</p>"
    created = client.post("/api/v1/recipes", json={
        "name": "Previously imported recipe",
        "instructions": [{"text": raw}, {"text": "Enjoy!"}],
    })
    assert created.status_code == 201
    recipe_id = created.json()["id"]
    for recipe in (created.json(), client.get(f"/api/v1/recipes/{recipe_id}").json(), client.get("/api/v1/recipes").json()[0]):
        assert [step["text"] for step in recipe["instructions"]] == ["Heat oil.\nCook & serve.", "Enjoy!"]
        assert [step["position"] for step in recipe["instructions"]] == [1, 2]
    sessions = app.dependency_overrides[get_session]()
    try:
        session = next(sessions)
        assert session.get(RecipeInstruction, created.json()["instructions"][0]["id"]).text == raw
    finally:
        sessions.close()


def test_openapi_includes_recipe_endpoints(client: TestClient) -> None:
    response = client.get("/api/openapi.json")

    assert response.status_code == 200
    assert "/api/v1/recipes" in response.json()["paths"]


def test_recipe_create_parses_raw_ingredient_text(client: TestClient) -> None:
    response = client.post(
        "/api/v1/recipes",
        json={"name": "Imported recipe", "ingredients": [{"raw_text": "2 stk. æg"}]},
    )

    assert response.status_code == 201
    ingredient = response.json()["ingredients"][0]
    assert ingredient["raw_text"] == "2 stk. æg"
    assert ingredient["ingredient_name"] == "æg"
    assert ingredient["quantity"] == "2"
    assert ingredient["unit"] == {"name": "piece", "symbol": "stk", "dimension": "count"}


def test_recipe_reuses_repeated_ingredients_in_one_request(client: TestClient) -> None:
    response = client.post(
        "/api/v1/recipes",
        json={
            "name": "CookBook crispy chicken",
            "ingredients": [
                {"raw_text": "1 tsp salt"},
                {"raw_text": "1 tsp white pepper"},
                {"raw_text": "1 tsp salt"},
            ],
        },
    )

    assert response.status_code == 201
    ingredients = response.json()["ingredients"]
    assert len(ingredients) == 3
    assert ingredients[0]["ingredient_name"] == ingredients[2]["ingredient_name"]


def test_recipe_estimates_nutrition_from_recognized_ingredients(client: TestClient) -> None:
    response = client.post("/api/v1/recipes", json={"name": "Simple meal", "servings": "2", "ingredients": [{"raw_text": "200 g kylling"}, {"raw_text": "100 g broccoli"}]})

    assert response.status_code == 201
    nutrition = response.json()["nutrition"]
    assert nutrition["estimated"] is True
    assert nutrition["coveragePercent"] == 100
    assert nutrition["calories"] > 0
    assert nutrition["proteinContent"] > 0


def test_supplied_nutrition_takes_priority_over_estimate(client: TestClient) -> None:
    supplied = {"calories": "123 kcal", "fatContent": "4 g", "carbohydrateContent": "5 g", "proteinContent": "6 g"}
    response = client.post("/api/v1/recipes", json={"name": "Labelled meal", "nutrition": supplied, "ingredients": [{"raw_text": "200 g kylling"}]})

    assert response.status_code == 201
    assert response.json()["nutrition"] == supplied


def test_metadata_only_nutrition_uses_ingredient_estimate(client: TestClient) -> None:
    response = client.post("/api/v1/recipes", json={"name": "Incomplete website nutrition", "servings": "4", "nutrition": {"@type": "NutritionInformation"}, "ingredients": [{"raw_text": "400 g pasta"}, {"raw_text": "500 g kyllingebryst"}]})

    assert response.status_code == 201
    assert response.json()["nutrition"]["estimated"] is True
    assert response.json()["nutrition"]["coveragePercent"] == 100


def test_legacy_shares_do_not_override_privacy_and_existing_meal_slots_are_retained(client: TestClient) -> None:
    recipe = client.post("/api/v1/recipes", json={
        "name": "Family pasta", "image_url": "https://example.com/pasta.jpg",
        "ingredients": [{"raw_text": "2 onions and butter"}],
    }).json()
    recipe_url = f"/api/v1/recipes/{recipe['id']}"
    owner = client.get("/api/v1/auth/me").json()
    invitation = client.post("/api/v1/auth/families/invitations", json={
        "family_name": "Neighbour", "email": "neighbour@example.com",
    }).json()
    neighbour = TestClient(app)
    accepted = neighbour.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={
        "display_name": "Neighbour", "password": "test-password-456",
    }).json()
    session_generator = app.dependency_overrides[get_session]()
    try:
        session = next(session_generator)
        session.get(Family, owner["family_id"]).always_share_recipes = True
        session.add(RecipeShare(recipe_id=recipe["id"], recipient_family_id=accepted["family_id"], created_by_user_id=owner["id"]))
        planned = MealPlanEntry(recipe_id=recipe["id"], family_id=accepted["family_id"],
                                meal_date=date(2026, 11, 26), meal_type=MealType.DINNER, notes="Existing notes")
        session.add(planned)
        session.commit()
        entry_id = planned.id
    finally:
        session_generator.close()

    assert recipe["is_public"] is True
    assert neighbour.get("/api/v1/recipes").json() == []
    assert neighbour.get(recipe_url).json()["owned_by_current_family"] is False
    assert neighbour.put(recipe_url, json={"name": "Changed"}).status_code == 404
    assert neighbour.patch(f"{recipe_url}/recipe-types", json={"recipe_types": ["Beverages"]}).status_code == 404
    assert neighbour.put(f"{recipe_url}/visibility", json={"is_public": False}).status_code == 404
    assert neighbour.put(f"{recipe_url}/rating", json={"rating": 4}).json()["family_rating"] == 4
    assert client.get(recipe_url).json()["family_rating"] is None
    assert neighbour.put("/api/v1/meal-plans/2026-11-25/dinner", json={"recipe_id": recipe["id"]}).status_code == 404
    assert neighbour.get("/api/v1/grocery-lists/week?week_start=2026-11-23").json()["items"]
    public_plan = neighbour.get("/api/v1/meal-plans/week?week_start=2026-11-23").json()
    assert public_plan["entries"][0]["recipe"]["detected_allergens"] == ["milk"]

    assert client.put(f"{recipe_url}/visibility", json={"is_public": False}).status_code == 200
    assert neighbour.get("/api/v1/recipes/public").json() == []
    assert neighbour.get(recipe_url).status_code == 404
    assert neighbour.post(f"/api/v1/recipes/public/{recipe['id']}/import").status_code == 404
    assert neighbour.put(f"{recipe_url}/rating", json={"rating": 5}).status_code == 404
    assert client.get(recipe_url).json()["name"] == "Family pasta"
    stored = neighbour.get("/api/v1/meal-plans/week?week_start=2026-11-23").json()["entries"][0]
    assert (stored["id"], stored["notes"]) == (entry_id, "Existing notes")
    assert stored["recipe"] == {"id": recipe["id"], "name": "", "image_url": None, "available": False, "detected_allergens": []}
    assert neighbour.get("/api/v1/grocery-lists/week?week_start=2026-11-23").json()["items"] == []
    assert client.put(f"{recipe_url}/shares", json={"family_ids": []}).status_code == 404
    assert neighbour.delete(f"{recipe_url}/shared-access").status_code == 404


def test_public_recipe_can_be_browsed_and_imported_as_independent_copy(client: TestClient) -> None:
    created = client.post("/api/v1/recipes", json={"name": "Public tacos", "tags": ["Mexican"], "meal_types": ["dinner"], "ingredients": [{"raw_text": "8 tortillas"}], "instructions": [{"text": "Fill tortillas."}]})
    recipe_id = created.json()["id"]
    assert client.put(f"/api/v1/recipes/{recipe_id}/visibility", json={"is_public": True}).json()["is_public"] is True
    provisioned = client.post("/api/v1/auth/families/invitations", json={"family_name": "Import family", "email": "import@example.com"})
    recipient = TestClient(app)
    recipient.post(f"/api/v1/auth/invitations/{provisioned.json()['token']}/accept", json={"display_name": "Importer", "password": "test-password-456"})
    assert [item["name"] for item in recipient.get("/api/v1/recipes/public").json()] == ["Public tacos"]
    imported = recipient.post(f"/api/v1/recipes/public/{recipe_id}/import")
    assert imported.status_code == 201
    assert imported.json()["id"] != recipe_id
    assert imported.json()["tags"] == ["Mexican"]
    copy_id = imported.json()["id"]
    assert imported.json()["imported_from_public"] is True
    assert imported.json()["is_public"] is False
    assert client.get(f"/api/v1/recipes/{copy_id}").status_code == 404
    assert client.get("/api/v1/recipes/public").json()[0]["saved_copy_id"] is None
    assert recipient.get("/api/v1/recipes/public").json()[0]["saved_copy_id"] == copy_id
    assert recipient.put(f"/api/v1/recipes/{copy_id}", json={"name": "My tacos"}).status_code == 200

    repeated = recipient.post(f"/api/v1/recipes/public/{recipe_id}/import")
    assert repeated.status_code == 200
    assert repeated.json()["id"] == copy_id
    assert repeated.json()["name"] == "My tacos"
    assert [item["id"] for item in recipient.get("/api/v1/recipes").json()] == [copy_id]
    assert [item["id"] for item in recipient.get("/api/v1/recipes/public").json()] == [recipe_id]
    assert recipient.put(f"/api/v1/recipes/{copy_id}/visibility", json={"is_public": True}).status_code == 422
    assert recipient.patch("/api/v1/recipes/bulk", json={"recipe_ids": [copy_id], "is_public": True}).status_code == 422

    client.delete(f"/api/v1/recipes/{recipe_id}")
    assert recipient.get(f"/api/v1/recipes/{copy_id}").json()["name"] == "My tacos"
    assert recipient.put(f"/api/v1/recipes/{copy_id}/visibility", json={"is_public": True}).status_code == 422
    assert recipient.post(f"/api/v1/recipes/public/{recipe_id}/import").status_code == 404


def test_legacy_exact_copies_are_grouped_and_reused_while_same_name_variations_remain(client: TestClient) -> None:
    payload = {
        "name": "Mushroom soup", "description": "For a cold day",
        "ingredients": [{"raw_text": "400 g mushrooms"}], "instructions": [{"text": "Simmer for 10 minutes."}],
    }
    source_id = client.post("/api/v1/recipes", json=payload).json()["id"]
    invitation = client.post("/api/v1/auth/families/invitations", json={"family_name": "Another family", "email": "legacy@example.com"}).json()
    recipient = TestClient(app)
    recipient.post(f"/api/v1/auth/invitations/{invitation['token']}/accept",
                   json={"display_name": "Recipient", "password": "test-password-456"})
    legacy_id = recipient.post("/api/v1/recipes", json=payload).json()["id"]
    different_id = recipient.post("/api/v1/recipes", json={
        **payload, "instructions": [{"text": "Roast the mushrooms before simmering."}],
    }).json()["id"]

    assert [item["id"] for item in recipient.get("/api/v1/recipes/public").json()] == [source_id, different_id]
    assert {item["id"] for item in recipient.get("/api/v1/recipes").json()} == {legacy_id, different_id}
    reused = recipient.post(f"/api/v1/recipes/public/{source_id}/import")
    assert reused.status_code == 200
    assert reused.json()["id"] == legacy_id
    assert {item["id"] for item in recipient.get("/api/v1/recipes").json()} == {legacy_id, different_id}


def test_recipe_metadata_suggestions_understand_danish_ingredients(client: TestClient) -> None:
    recipe = client.post("/api/v1/recipes", json={"name": "Kyllingetacos", "ingredients": [{"raw_text": "8 tortillas"}, {"raw_text": "400 g kylling"}]})
    suggestions = client.post(f"/api/v1/recipes/{recipe.json()['id']}/metadata-suggestions")
    assert suggestions.status_code == 200
    assert "Mexican" in suggestions.json()["tags"]
    assert "Chicken" in suggestions.json()["tags"]
    assert "dinner" in suggestions.json()["meal_types"]


def test_owned_recipes_can_be_updated_in_bulk(client: TestClient) -> None:
    first = client.post("/api/v1/recipes", json={"name": "First", "tags": ["Old"]}).json()
    second = client.post("/api/v1/recipes", json={"name": "Second", "tags": ["Old", "Keep"]}).json()
    updated = client.patch("/api/v1/recipes/bulk", json={"recipe_ids": [first["id"], second["id"]], "is_public": True, "add_tags": ["Winter"], "remove_tags": ["Old"]})
    assert updated.status_code == 200
    assert {item["name"]: item["tags"] for item in updated.json()} == {"First": ["Winter"], "Second": ["Keep", "Winter"]}
    assert all(item["is_public"] is True for item in updated.json())


def test_bulk_update_rejects_a_recipe_not_owned_by_the_family(client: TestClient) -> None:
    recipe = client.post("/api/v1/recipes", json={"name": "Owner only"}).json()
    provisioned = client.post("/api/v1/auth/families/invitations", json={"family_name": "Other family", "email": "other@example.com"})
    recipient = TestClient(app)
    recipient.post(f"/api/v1/auth/invitations/{provisioned.json()['token']}/accept", json={"display_name": "Other", "password": "test-password-456"})
    assert recipient.patch("/api/v1/recipes/bulk", json={"recipe_ids": [recipe["id"]], "is_public": True}).status_code == 422


def test_scan_language_is_validated_and_passed_to_ocr(client, monkeypatch):
    from madplanner.schemas.recipe_scan import RecipeScanPreview
    calls = []
    def preview(self, image, language='auto'):
        calls.append(language)
        return RecipeScanPreview(name='Test recipe', raw_text='Text')
    monkeypatch.setattr('madplanner.services.recipe_scan.RecipeScanService.preview', preview)
    for language in ['auto', 'en', 'da', 'nl']:
        result = client.post('/api/v1/recipe-scans/preview', params={'language': language}, content=b'\xff\xd8\xffphoto', headers={'Content-Type': 'image/jpeg'})
        assert result.status_code == 200
    invalid = client.post('/api/v1/recipe-scans/preview?language=unsupported', content=b'\xff\xd8\xffphoto', headers={'Content-Type': 'image/jpeg'})
    assert invalid.status_code == 422
    assert calls == ['auto', 'en', 'da', 'nl']


def test_scanned_recipe_with_long_ingredient_notes_saves_and_round_trips(client):
    raw = "1 Big Mac (McDonald's). " + "This is a long printed ingredient note. " * 12
    payload = {'name': 'Scanned pizza regression', 'ingredients': [{'raw_text': raw, 'notes': 'Reviewed by the cook.'}], 'instructions': []}
    response = client.post('/api/v1/recipes', json=payload)
    assert response.status_code == 201
    saved = response.json()
    ingredient = saved['ingredients'][0]
    assert ingredient['raw_text'] == raw
    assert ingredient['ingredient_name'] == "Big Mac (McDonald's)"
    assert len(ingredient['ingredient_name'].casefold()) <= 200
    assert ingredient['quantity'] == '1'
    assert ingredient['notes'] == 'Reviewed by the cook.\n' + ("This is a long printed ingredient note. " * 12).strip()
    retrieved = client.get(f"/api/v1/recipes/{saved['id']}").json()
    for field in ('id', 'raw_text', 'ingredient_name', 'notes'):
        assert retrieved['ingredients'][0][field] == ingredient[field]
    from decimal import Decimal
    assert Decimal(retrieved['ingredients'][0]['quantity']) == Decimal(ingredient['quantity'])
    assert client.put(f"/api/v1/recipes/{saved['id']}", json=payload).status_code == 200


def test_recipes_are_public_by_default_and_personal_family_filters_are_preserved(client: TestClient) -> None:
    original = client.post('/api/v1/recipes', json={'name': 'Original recipe'}).json()
    invitation = client.post('/api/v1/auth/families/invitations', json={'family_name': 'Neighbour', 'email': 'neighbour@example.com'}).json()
    recipient = TestClient(app)
    recipient.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={'display_name': 'Neighbour', 'password': 'test-password-456'})
    future = client.post('/api/v1/recipes', json={'name': 'Future recipe'}).json()
    assert {r['id'] for r in recipient.get('/api/v1/recipes/public').json()} == {original['id'], future['id']}
    assert {r['id'] for r in client.get('/api/v1/recipes/public').json()} == {original['id'], future['id']}

    imported = recipient.post(f"/api/v1/recipes/public/{original['id']}/import").json()
    assert imported['is_public'] is False
    assert recipient.post(f"/api/v1/recipes/public/{imported['id']}/import").status_code == 404
    family = recipient.get('/api/v1/recipes/sharing/preferences').json()['families'][0]
    hidden_url = f"/api/v1/recipes/sharing/hidden/{family['id']}"
    assert recipient.put(hidden_url, json={'enabled': True}).status_code == 200
    assert recipient.get('/api/v1/recipes/public').json() == []
    assert recipient.put(hidden_url, json={'enabled': False}).status_code == 200

    client.put(f"/api/v1/recipes/{original['id']}/visibility", json={'is_public': False})
    assert {r['id'] for r in recipient.get('/api/v1/recipes/public').json()} == {future['id']}
    assert recipient.get(f"/api/v1/recipes/{imported['id']}").status_code == 200
    assert client.get(f"/api/v1/recipes/{original['id']}").status_code == 200
    assert client.put('/api/v1/recipes/sharing/always', json={'enabled': True}).status_code == 404
    assert recipient.put('/api/v1/recipes/sharing/hidden/999999', json={'enabled': True}).status_code == 422
    assert TestClient(app).get('/api/v1/recipes/public').status_code == 401


def test_viewer_filter_is_personal_and_cannot_change_recipe_privacy(client: TestClient) -> None:
    invitation = client.post('/api/v1/auth/family/invitations', json={'email': 'viewer@example.com', 'role': 'viewer'}).json()
    viewer = TestClient(app)
    assert viewer.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={'display_name': 'Viewer', 'password': 'test-password-456'}).status_code == 201
    recipe = client.post('/api/v1/recipes', json={'name': 'Own recipe'}).json()
    recipe_url = f"/api/v1/recipes/{recipe['id']}"
    assert viewer.put(f"{recipe_url}/visibility", json={'is_public': False}).status_code == 403
    assert viewer.patch(f"{recipe_url}/recipe-types", json={'recipe_types': ['Bread']}).status_code == 403
    invitation = client.post('/api/v1/auth/families/invitations', json={'family_name': 'Other', 'email': 'other@example.com'}).json()
    other = TestClient(app)
    other.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={'display_name': 'Other', 'password': 'test-password-456'})
    other.post('/api/v1/recipes', json={'name': 'Other soup'})
    family = viewer.get('/api/v1/recipes/sharing/preferences').json()['families'][0]
    assert viewer.put(f"/api/v1/recipes/sharing/hidden/{family['id']}", json={'enabled': True}).status_code == 200
    assert [r['id'] for r in viewer.get('/api/v1/recipes/public').json()] == [recipe['id']]
    assert len(client.get('/api/v1/recipes/public').json()) == 2


def test_beverage_type_can_be_selected_when_saving_an_import(client: TestClient) -> None:
    types = client.get('/api/v1/auth/family/recipe-types').json()
    beverage = next(item for item in types if item['name'] == 'Beverages')
    assert beverage['meal_type'] is None
    result = client.post('/api/v1/recipes', json={
        'name': 'Lemonade', 'source_url': 'https://example.com/lemonade',
        'recipe_types': ['Beverages'], 'ingredients': [{'raw_text': '2 lemons'}],
        'instructions': [{'text': 'Mix with water and chill.'}],
    })
    assert result.status_code == 201
    saved = client.get(f"/api/v1/recipes/{result.json()['id']}").json()
    assert saved['recipe_types'] == ['Beverages']
    assert saved['meal_types'] == []


def test_spices_is_available_to_new_families_and_can_be_assigned_to_a_recipe(client: TestClient) -> None:
    types = client.get('/api/v1/auth/family/recipe-types').json()
    spices = [item for item in types if item['name'] == 'Spices']
    assert len(spices) == 1
    assert spices[0]['meal_type'] is None

    result = client.post('/api/v1/recipes', json={'name': 'Taco seasoning', 'recipe_types': ['Spices']})
    assert result.status_code == 201
    recipe_url = f"/api/v1/recipes/{result.json()['id']}"
    saved = client.get(recipe_url).json()
    assert saved['recipe_types'] == ['Spices']
    assert saved['meal_types'] == []
