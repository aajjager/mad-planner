from collections import Counter, defaultdict
import json
import re
import unicodedata

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from madplanner.models import Family, FamilyMembership, Recipe, RecipeActivity, User
from madplanner.schemas.achievements import (
    AchievementProgress, AchievementsResponse, ActivityKind, ActivityTotals, FamilyStanding, MemberStanding,
    TrackFamilyStanding, TrackLeaderboard, TrackStanding,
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


def lock_achievement_user(session: Session, user_id: int) -> None:
    # Serialize activity for a user across families so each committed threshold
    # belongs to exactly one event, including concurrent requests.
    session.execute(select(User.id).where(User.id == user_id).with_for_update()).scalar_one()


def mark_cooked(session: Session, family_id: int, user_id: int, recipe: Recipe) -> RecipeActivity | None:
    lock_achievement_user(session, user_id)
    key = _cook_key(recipe)
    if is_cooked(session, family_id, user_id, recipe):
        return None
    activity = RecipeActivity(family_id=family_id, user_id=user_id, recipe_id=recipe.id, kind="cooked",
                              activity_key=key, imported=False, criteria=qualifying_criteria(recipe))
    session.add(activity)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        if find_activity(session, family_id, user_id, "cooked", key) is None:
            raise
        return None
    return activity


def rank_progress(kind: ActivityKind, criterion: str, count: int, targets: tuple[int, ...]) -> AchievementProgress:
    rank = sum(count >= target for target in targets)
    return AchievementProgress(kind=kind, criterion=criterion, count=count, rank=rank,
                               next_target=targets[rank] if rank < len(targets) else None)


def track_targets(kind: str, criterion: str) -> tuple[int, ...] | None:
    if criterion == "all":
        return {"added": ADD_TARGETS, "imported": IMPORT_TARGETS, "cooked": COOK_TARGETS}.get(kind)
    if kind not in ("added", "cooked"):
        return None
    if criterion in CUISINES:
        return CUISINE_TARGETS
    if criterion in TYPES or criterion in FOODS:
        return FOOD_TARGETS
    return None


def _tracks(kind: str, imported: bool, criteria: list[str]) -> list[tuple[str, str]]:
    tracks = [(kind, "all"), *((kind, criterion) for criterion in set(criteria) if criterion != "all" and track_targets(kind, criterion))]
    if imported:
        tracks.append(("imported", "all"))
    return tracks


def achievement_celebration(session: Session, activity: RecipeActivity | None) -> str | None:
    """Return upgrades caused by this newly committed event, not a historical replay."""
    if activity is None or activity.user_id is None:
        return None
    relevant = set(_tracks(activity.kind, activity.imported, activity.criteria))
    counts: Counter[tuple[str, str]] = Counter()
    for kind, imported, criteria in session.execute(
        select(RecipeActivity.kind, RecipeActivity.imported, RecipeActivity.criteria).where(
            RecipeActivity.user_id == activity.user_id, RecipeActivity.id <= activity.id,
        )
    ):
        counts.update(track for track in _tracks(kind, imported, criteria) if track in relevant)
    badges = []
    for (kind, criterion), count in sorted(counts.items()):
        targets = track_targets(kind, criterion)
        if targets and count in targets:
            badges.append(rank_progress(kind, criterion, count, targets).model_dump())
    if not badges:
        return None
    return json.dumps({"user_id": activity.user_id, "family_id": activity.family_id, "badges": badges}, separators=(",", ":"))


def _legacy_activity(session: Session):
    from madplanner.services.starter_recipes import STARTER_RECIPES

    starter_signatures = {(recipe.name, recipe.description) for recipe in STARTER_RECIPES}
    recorded = select(RecipeActivity.id).where(
        RecipeActivity.recipe_id == Recipe.id, RecipeActivity.kind == "added",
    ).exists()
    for family_id, name, description, imported_from in session.execute(
        select(Recipe.family_id, Recipe.name, Recipe.description, Recipe.imported_from_recipe_id)
        .where(Recipe.family_id.is_not(None), ~recorded)
    ):
        if imported_from is None and (name, description) in starter_signatures:
            continue
        yield family_id, imported_from is not None


def track_leaderboard(session: Session, kind: str, criterion: str) -> TrackLeaderboard:
    overall = kind == "all" and criterion == "all"
    targets = track_targets(kind, criterion)
    if not overall and targets is None:
        raise ValueError("Unknown achievement")
    families = {family.id: TrackFamilyStanding(id=family.id, name=family.name)
                for family in session.scalars(select(Family))}
    members: dict[int, TrackStanding] = {}
    family_members: dict[tuple[int, int], TrackStanding] = {}
    for family_id, user_id, name in session.execute(
        select(FamilyMembership.family_id, User.id, User.display_name)
        .join(User, FamilyMembership.user_id == User.id)
    ):
        member = members.setdefault(user_id, TrackStanding(id=user_id, name=name))
        member.family_names.append(families[family_id].name)
        family_members[family_id, user_id] = TrackStanding(id=user_id, name=name)

    for family_id, user_id, action, imported, criteria in session.execute(
        select(RecipeActivity.family_id, RecipeActivity.user_id, RecipeActivity.kind,
               RecipeActivity.imported, RecipeActivity.criteria)
    ):
        count = (1 + int(imported)) if overall else int((kind, criterion) in _tracks(action, imported, criteria))
        families[family_id].count += count
        if user_id in members:
            members[user_id].count += count
        local_member = family_members.get((family_id, user_id))
        if local_member is not None:
            local_member.count += count

    # Older records establish family totals, but cannot establish personal or
    # historical category achievements. Keep the existing overall totals intact.
    if criterion == "all" and kind in ("all", "added", "imported"):
        for family_id, imported in _legacy_activity(session):
            families[family_id].count += (1 + int(imported)) if overall else int(kind == "added" or imported)

    for member in members.values():
        member.family_names.sort(key=str.casefold)
        if targets:
            member.rank = sum(member.count >= target for target in targets)
    def key(row: TrackStanding) -> tuple[int, str, int]:
        return -row.count, row.name.casefold(), row.id

    for (family_id, _), member in family_members.items():
        families[family_id].members.append(member)
    for family in families.values():
        family.members.sort(key=key)
    return TrackLeaderboard(members=sorted(members.values(), key=key), families=sorted(families.values(), key=key))


def achievements(session: Session, user_id: int) -> AchievementsResponse:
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

    for legacy_family, imported in _legacy_activity(session):
        families[legacy_family].added += 1
        families[legacy_family].imported += int(imported)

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
