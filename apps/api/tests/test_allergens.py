import pytest

from madplanner.models.recipe import RecipeIngredient
from madplanner.schemas.allergens import Allergen
from madplanner.services.allergens import detect_allergens


@pytest.mark.parametrize(("ingredient", "expected"), [
    ("2 dl hvedemel", [Allergen.GLUTEN]),
    ("laktosefri mælk", [Allergen.MILK]),
    ("100 g walnoten", [Allergen.NUTS]),
    ("pindakaas", [Allergen.PEANUTS]),
    ("æggehvider", [Allergen.EGGS]),
    ("edamame", [Allergen.SOY]),
    ("tahini", [Allergen.SESAME]),
    ("kabeljauw", [Allergen.FISH]),
    ("friske rejer", [Allergen.CRUSTACEANS]),
    ("oestersaus", [Allergen.MOLLUSCS]),
    ("knolselderij", [Allergen.CELERY]),
    ("sennepsfrø", [Allergen.MUSTARD]),
    ("lupinmel", [Allergen.LUPIN]),
    ("dried apricots (E 220)", [Allergen.SULPHITES]),
    ("almond milk", [Allergen.NUTS]),
    ("peanut butter and cream", [Allergen.MILK, Allergen.PEANUTS]),
    ("oat milk or soy sauce", [Allergen.GLUTEN, Allergen.SOY]),
    ("gluten-free bread, butter and barley", [Allergen.GLUTEN, Allergen.MILK]),
    ("glutenvrij brood or glutenfri pasta", []),
    ("coconut milk, butter beans, cream of tartar, rice flour, and eggplant", []),
])
def test_common_ingredients_flag_possible_allergens(ingredient: str, expected: list[Allergen]) -> None:
    assert detect_allergens([RecipeIngredient(raw_text=ingredient)]) == expected


def test_flags_ingredient_notes_and_deduplicates_matches() -> None:
    ingredients = [
        RecipeIngredient(raw_text="sauce", notes="may contain barley and mustard"),
        RecipeIngredient(raw_text="potatoes", preparation="stir in butter"),
        RecipeIngredient(raw_text="Dijon"),
    ]
    assert detect_allergens(ingredients) == [Allergen.GLUTEN, Allergen.MILK, Allergen.MUSTARD]
