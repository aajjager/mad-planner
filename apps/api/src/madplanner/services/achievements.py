from collections import Counter, defaultdict
import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from madplanner.models import Family, FamilyMembership, Recipe, RecipeActivity, User
from madplanner.schemas.achievements import (
    AchievementProgress, AchievementsResponse, ActivityKind, ActivityTotals, FamilyStanding, MemberStanding,
)

IMPORT_TARGETS = (1, 5, 10, 25, 50, 100, 200, 400, 650, 1000)
ADD_TARGETS = (1, 5, 15, 30, 60, 120, 250, 400, 650, 1000)
COOK_TARGETS = (1, 5, 10, 25, 50, 100, 175, 300, 500, 750)
CUISINE_TARGETS = (1, 3, 5, 10, 20, 35, 60, 100, 160, 250)
FOOD_TARGETS = (1, 5, 10, 20, 35, 60, 100, 160, 250, 400)

CUISINES = {
    "asian": ("asian", "asiatisk", "asiatisch", "chinese", "kinesisk", "chinees", "japanese", "japansk", "japans", "thai", "thais", "korean", "koreansk", "koreaans", "vietnamese", "vietnamesisk", "vietnamees"),
    "american": ("american", "amerikansk", "amerikaans", "usa"),
    "spanish": ("spanish", "spansk", "spaans"),
    "italian": ("italian", "italiensk", "italiaans"),
    "mexican": ("mexican", "mexicansk", "mexicaans"),
    "nordic": ("nordic", "nordisk", "noords", "scandinavian", "danish", "dansk", "deens"),
    "indian": ("indian", "indisk", "indiaas"),
    "mediterranean": ("mediterranean", "middelhavet", "mediterraan", "greek", "græsk", "grieks"),
    "french": ("french", "fransk", "frans"),
}
TYPES = {
    "dinner": ("dinner", "aftensmad", "hovedret", "hovedretter", "avondeten", "hoofdgerecht", "hoofdgerechten"),
    "breakfast": ("breakfast", "morgenmad", "ontbijt"),
    "lunch": ("lunch", "frokost"),
    "dessert": ("dessert", "desserts", "nagerecht", "kage", "cake", "taart"),
    "beverages": ("beverages", "beverage", "drinks", "drikkevarer", "dranken"),
    "bread": ("bread", "brød", "brood"),
    "soup": ("soup", "suppe", "soep"),
}
FOODS = {
    "rice": ("rice", "ris", "rijst"),
    "potatoes": ("potato", "potatoes", "kartoffel", "kartofler", "aardappel", "aardappelen", "aardappels"),
    "pasta": ("pasta", "spaghetti", "penne", "macaroni", "lasagne", "lasagna", "fettuccine", "linguine"),
    "chicken": ("chicken", "kylling", "kyllingebryst", "kip", "kipfilet"),
    "fish": ("fish", "fisk", "vis", "salmon", "laks", "zalm", "tuna", "tun", "tonijn", "cod", "torsk", "kabeljauw"),
    "beans": ("bean", "beans", "bønne", "bønner", "kikærter", "chickpeas", "bonen", "kikkererwten"),
}


def _words(values: list[str | None]) -> set[str]:
    return set(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", " ".join(filter(None, values))).casefold()))


def qualifying_criteria(recipe: Recipe) -> list[str]:
    tags = [tag.name for tag in recipe.tags]
    cuisine = _words([recipe.cuisine])
    cuisine.update(label.strip().casefold() for label in [*tags, recipe.category or ""])
    cuisine_matches = {key for key, aliases in CUISINES.items() if cuisine.intersection(aliases)}

    type_labels = {label.strip().casefold() for name in [
        *tags, recipe.category or "", *(recipe.meal_types or []),
        *(value for item in recipe.recipe_types for value in (item.name, item.meal_type or "")),
    ] for label in re.split(r"[,;/|]", name)}
    type_matches = {key for key, aliases in TYPES.items() if type_labels.intersection(aliases)}
    foods = _words([*tags, *(item.raw_text for item in recipe.ingredients),
                    *(item.ingredient.name for item in recipe.ingredients if item.ingredient)])
    food_matches = {key for key, aliases in FOODS.items() if foods.intersection(aliases)}
    return sorted(cuisine_matches | type_matches | food_matches)


def find_activity(session: Session, family_id: int, user_id: int, kind: str, key: str) -> RecipeActivity | None:
    return session.scalar(select(RecipeActivity).where(
        RecipeActivity.family_id == family_id, RecipeActivity.user_id == user_id,
        RecipeActivity.kind == kind, RecipeActivity.activity_key == key,
    ))


def _cook_key(recipe: Recipe) -> str:
    return f"recipe:{recipe.imported_from_recipe_id or recipe.id}"


def is_cooked(session: Session, family_id: int, user_id: int, recipe: Recipe) -> bool:
    return find_activity(session, family_id, user_id, "cooked", _cook_key(recipe)) is not None


def mark_cooked(session: Session, family_id: int, user_id: int, recipe: Recipe) -> None:
    key = _cook_key(recipe)
    if is_cooked(session, family_id, user_id, recipe):
        return
    session.add(RecipeActivity(family_id=family_id, user_id=user_id, recipe_id=recipe.id, kind="cooked",
                               activity_key=key, imported=False, criteria=qualifying_criteria(recipe)))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        if find_activity(session, family_id, user_id, "cooked", key) is None:
            raise


def rank_progress(kind: ActivityKind, criterion: str, count: int, targets: tuple[int, ...]) -> AchievementProgress:
    rank = sum(count >= target for target in targets)
    return AchievementProgress(kind=kind, criterion=criterion, count=count, rank=rank,
                               next_target=targets[rank] if rank < len(targets) else None)


def achievements(session: Session, user_id: int) -> AchievementsResponse:
    from madplanner.services.starter_recipes import STARTER_RECIPES

    families = {family.id: FamilyStanding(id=family.id, name=family.name, members=[])
                for family in session.scalars(select(Family))}
    members: dict[tuple[int, int], MemberStanding] = {}
    for family, member_id, name in session.execute(
        select(FamilyMembership.family_id, User.id, User.display_name).join(User, FamilyMembership.user_id == User.id)
    ):
        member = MemberStanding(id=member_id, name=name)
        members[family, member_id] = member
        families[family].members.append(member)

    counts: dict[str, Counter[str]] = defaultdict(Counter)
    for act_family, act_user, kind, imported, criteria in session.execute(
        select(RecipeActivity.family_id, RecipeActivity.user_id, RecipeActivity.kind,
               RecipeActivity.imported, RecipeActivity.criteria)
    ):
        member = members.get((act_family, act_user)) if act_user is not None else None
        for action in (kind, "imported") if imported else (kind,):
            _increment(families[act_family], action)
            if member:
                _increment(member, action)
            if act_user == user_id:
                counts[action]["all"] += 1
                if action != "imported":
                    counts[action].update(criteria)

    # Older recipes carry a family and sometimes a community import source.
    # Their original member and cooking completion were never recorded.
    starter_signatures = {(recipe.name, recipe.description) for recipe in STARTER_RECIPES}
    recorded = select(RecipeActivity.id).where(
        RecipeActivity.recipe_id == Recipe.id, RecipeActivity.kind == "added",
    ).exists()
    for legacy_family, name, description, imported_from in session.execute(
        select(Recipe.family_id, Recipe.name, Recipe.description, Recipe.imported_from_recipe_id)
        .where(Recipe.family_id.is_not(None), ~recorded)
    ):
        if imported_from is None and (name, description) in starter_signatures:
            continue
        families[legacy_family].added += 1
        families[legacy_family].imported += imported_from is not None

    progress = [
        rank_progress("added", "all", counts["added"]["all"], ADD_TARGETS),
        rank_progress("imported", "all", counts["imported"]["all"], IMPORT_TARGETS),
        rank_progress("cooked", "all", counts["cooked"]["all"], COOK_TARGETS),
    ]
    for action in ("added", "cooked"):
        progress.extend(rank_progress(action, criterion, counts[action][criterion], targets)
                        for group, targets in ((TYPES, FOOD_TARGETS), (CUISINES, CUISINE_TARGETS), (FOODS, FOOD_TARGETS))
                        for criterion in group)
    for family in families.values():
        family.members.sort(key=_standing_key)
    return AchievementsResponse(progress=progress, families=sorted(families.values(), key=_standing_key))


def _increment(total: ActivityTotals, action: str) -> None:
    setattr(total, action, getattr(total, action) + 1)


def _standing_key(standing: MemberStanding | FamilyStanding) -> tuple[int, str, int]:
    return -standing.score, standing.name.casefold(), standing.id
