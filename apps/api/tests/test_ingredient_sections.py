import importlib.util
import json
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from madplanner.api.routes.recipe_imports import get_recipe_importer
from madplanner.importers.json_ld import parse_json_ld_recipe
from madplanner.importers.html import parse_html_recipe
from madplanner.ingredient_sections import split_ingredient_headings, matching_sections
from madplanner.main import app
from madplanner.schemas.imported_recipe import ImportedRecipePreview
from test_recipes_api import client  # Reuse the isolated authenticated test database.


def test_json_ld_named_groups_preserve_duplicate_ingredients():
    payload = {"@type": "Recipe", "name": "Berry tart", "recipeIngredient": [
        {"name": "Bund", "itemListElement": ["2 g salt", "1 cup flour"]},
        {"name": "Fyld", "itemListElement": ["2 g salt", {"text": "2 cups berries"}]},
    ]}
    recipe = parse_json_ld_recipe('<script type="application/ld+json">' + json.dumps(payload) + '</script>', "https://example.com/tart")
    assert recipe.ingredients == ["2 g salt", "1 cup flour", "2 g salt", "2 cups berries"]
    assert recipe.ingredient_sections == ["Bund", "Bund", "Fyld", "Fyld"]


@pytest.mark.parametrize("markup", [
    """<div class="wprm-recipe-ingredient-group"><h4>Bund</h4><ul><li class="wprm-recipe-ingredient">1 cup flour</li></ul></div>
    <div class="wprm-recipe-ingredient-group"><h4>Fyld</h4><ul><li class="wprm-recipe-ingredient">2 cups berries</li></ul></div>""",
    """<ul class="components-list"><li class="components"><h4>Bund</h4></li><li class="components">1 cup flour</li>
    <li class="components"><h4>Fyld</h4></li><li class="components">2 cups berries</li></ul>""",
    """<div class="c-recipe__ingredients-group"><h3>Bund</h3><table><tr><th>flour</th><td>1 cup</td></tr></table></div>
    <div class="c-recipe__ingredients-group"><h3>Fyld</h3><table><tr><th>berries</th><td>2 cups</td></tr></table></div>""",
    """<div class="recipe-ingredients"><h4>Bund</h4><ul><li>1 cup flour</li></ul>
    <h4>Fyld</h4><ul><li>2 cups berries</li></ul></div>""",
])
def test_flat_json_ld_matches_visible_sections_without_rewriting_amounts(markup):
    values = ["1 cup flour", "2 cups berries"]
    payload = {"@type": "Recipe", "name": "Berry tart", "recipeIngredient": values}
    html = '<script type="application/ld+json">' + json.dumps(payload) + '</script>' + markup
    preview = parse_json_ld_recipe(html, "https://example.com/tart")
    assert preview.ingredients == values
    assert preview.ingredient_sections == ["Bund", "Fyld"]


def test_html_fallback_preserves_sections_and_repeated_rows():
    recipe = parse_html_recipe(
        '<h1>Tart</h1><div class="ingredients"><h4>Bund</h4><ul><li>1 g salt</li></ul>'
        '<h4>Fyld</h4><ul><li>1 g salt</li></ul></div>',
        "https://example.com/tart",
    )
    assert recipe.ingredients == ["1 g salt", "1 g salt"]
    assert recipe.ingredient_sections == ["Bund", "Fyld"]


def test_conservative_headings_and_recovery_matching():
    assert split_ingredient_headings(["Sauce", "2 g salt"]) == (["Sauce", "2 g salt"], [None, None])
    assert split_ingredient_headings(["Bund:", "200 g flour", "Fyld:", "100 g berries"]) == (
        ["200 g flour", "100 g berries"], ["Bund", "Fyld"],
    )
    assert matching_sections(["200g flour"], ["300 g flour"], ["Bund"]) is None
    assert matching_sections(["100 g berries"], ["100 g berries"], ["Fyld"]) == ["Fyld"]


def test_sections_save_edit_and_copy(client):
    payload = {"name": "Berry tart", "ingredients": [
        {"raw_text": "2 g salt", "section": " Bund "},
        {"raw_text": "2 g salt", "section": "Fyld"},
        {"raw_text": "1 lemon"},
    ]}
    response = client.post("/api/v1/recipes", json=payload)
    assert response.status_code == 201
    recipe = response.json()
    assert [item["section"] for item in recipe["ingredients"]] == ["Bund", "Fyld", None]
    payload["ingredients"][1]["section"] = "Fruit filling"
    edit = client.put(f"/api/v1/recipes/{recipe['id']}", json=payload)
    assert edit.status_code == 200
    assert [item["section"] for item in edit.json()["ingredients"]] == ["Bund", "Fruit filling", None]

    invitation = client.post("/api/v1/auth/families/invitations", json={
        "family_name": "Other family", "email": "other@example.com",
    }).json()
    other = TestClient(app)
    accept = other.post(f"/api/v1/auth/invitations/{invitation['token']}/accept", json={
        "display_name": "Sam", "password": "ingredient-test-456",
    })
    assert accept.status_code in (200, 201)
    copy = other.post(f"/api/v1/recipes/public/{recipe['id']}/import")
    assert copy.status_code == 201
    assert [item["section"] for item in copy.json()["ingredients"]] == ["Bund", "Fruit filling", None]
    assert other.post(f"/api/v1/recipe-imports/sections/{recipe['id']}/recover").status_code == 404


def test_recovery_changes_only_sections_when_all_saved_rows_match(client):
    class StubImporter:
        def preview(self, url):
            return ImportedRecipePreview(name="Tart", source_url=url,
                ingredients=["1 cup flour", "2 cups berries"], ingredient_sections=["Bund", "Fyld"],
                instructions=[], parser="json-ld")

    app.dependency_overrides[get_recipe_importer] = StubImporter
    try:
        saved = client.post("/api/v1/recipes", json={
            "name": "Saved tart", "source_url": "https://example.com/tart",
            "ingredients": [{"raw_text": "1 cup flour", "quantity": 1, "notes": "My note"},
                            {"raw_text": "2 cups berries", "quantity": 2}],
        }).json()
        saved = client.get(f"/api/v1/recipes/{saved['id']}").json()
        path = f"/api/v1/recipe-imports/sections/{saved['id']}/recover"
        assert client.post(path).json() == {"updated": True}
        recovered = client.get(f"/api/v1/recipes/{saved['id']}").json()["ingredients"]
        assert recovered == [{**item, "section": name} for item, name in zip(saved["ingredients"], ["Bund", "Fyld"])]
        assert client.post(path).json() == {"updated": False}

        edited = client.post("/api/v1/recipes", json={
            "name": "Modified tart", "source_url": "https://example.com/tart",
            "ingredients": [{"raw_text": "3 cups flour"}, {"raw_text": "2 cups berries"}],
        }).json()
        edited = client.get(f"/api/v1/recipes/{edited['id']}").json()
        assert client.post(f"/api/v1/recipe-imports/sections/{edited['id']}/recover").json() == {"updated": False}
        assert client.get(f"/api/v1/recipes/{edited['id']}").json()["ingredients"] == edited["ingredients"]
    finally:
        app.dependency_overrides.pop(get_recipe_importer, None)


def test_upgrade_converts_legacy_headings_but_preserves_real_ingredient_ids_and_text():
    migration = Path(__file__).parents[1] / "migrations/versions/20261214_45_ingredient_sections.py"
    spec = importlib.util.spec_from_file_location("ingredient_sections_migration", migration)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.exec_driver_sql("""CREATE TABLE recipe_ingredients (
            id INTEGER PRIMARY KEY, recipe_id INTEGER, position INTEGER, raw_text TEXT,
            quantity NUMERIC, quantity_max NUMERIC, unit_id INTEGER, preparation TEXT, notes TEXT
        )""")
        connection.exec_driver_sql("""INSERT INTO recipe_ingredients(id,recipe_id,position,raw_text,quantity) VALUES
            (1,1,1,'Bund:',NULL),(2,1,2,'1 cup flour',1),(3,1,3,'Fyld:',NULL),(4,1,4,'2 cups berries',2),
            (5,2,1,'Sauce',NULL),(6,2,2,'1 lemon',1)""")
        with Operations.context(MigrationContext.configure(connection)):
            module.upgrade()
        result = connection.exec_driver_sql("SELECT id, raw_text, section, quantity FROM recipe_ingredients ORDER BY id").all()
        assert result == [(2,"1 cup flour","Bund",1),(4,"2 cups berries","Fyld",2),(5,"Sauce",None,None),(6,"1 lemon",None,1)]
