from collections import Counter
from datetime import date, timedelta

from madplanner.models import MealType, Recipe
from madplanner.repositories.planner import MealPlanRepository
from madplanner.repositories.recipes import RecipeRepository
from madplanner.schemas.planner import MealSuggestion, MealSuggestionPreferences, PlannedRecipe, WeeklyMealSuggestionOption, WeeklyMealSuggestionsResponse
from madplanner.services.allergens import detect_allergens

_MEAL_WORDS = {
    MealType.BREAKFAST: {"breakfast", "morgenmad", "brunch"},
    MealType.LUNCH: {"lunch", "frokost"},
    MealType.DINNER: {"dinner", "aftensmad", "hovedret", "hovedretter"},
}
_SEASON_WORDS = {
    "winter": {"winter", "vinter", "winterse", "stew", "soup", "gryderet", "suppe"},
    "spring": {"spring", "forår", "lente", "asparagus", "salad", "asparges", "salat"},
    "summer": {"summer", "sommer", "zomer", "grill", "salad", "barbecue", "salat"},
    "autumn": {"autumn", "fall", "efterår", "herfst", "pumpkin", "mushroom", "græskar", "svamp"},
}


class MealSuggestionService:
    def __init__(self, planner: MealPlanRepository, recipes: RecipeRepository, household_size: int, rating_filter_enabled: bool = False, rating_minimum: int = 3, rating_target_percent: int = 50) -> None:
        self.planner = planner
        self.recipes = recipes
        self.household_size = household_size
        self.rating_filter_enabled = rating_filter_enabled
        self.rating_minimum = rating_minimum
        self.rating_target_percent = rating_target_percent

    def suggest_week(self, requested_date: date, preferences: MealSuggestionPreferences) -> WeeklyMealSuggestionsResponse:
        week_start = requested_date - timedelta(days=requested_date.weekday())
        week_end = week_start + timedelta(days=6)
        existing = {(entry.meal_date, entry.meal_type) for entry in self.planner.list_between(week_start, week_end)}
        existing.update((item.meal_date, item.meal_type) for item in self.planner.list_exclusions_between(week_start, week_end))
        recipes = self.recipes.list()
        allergens = {recipe.id: detect_allergens(recipe.ingredients) for recipe in recipes}
        excluded = set(preferences.excluded_allergens)
        if excluded:
            recipes = [recipe for recipe in recipes if excluded.isdisjoint(allergens[recipe.id])]
        if preferences.max_cooking_time_minutes is not None:
            within_limit = [recipe for recipe in recipes if recipe.total_time_minutes is not None and recipe.total_time_minutes <= preferences.max_cooking_time_minutes]
            if within_limit:
                recipes = within_limit

        season = self._season(week_start)
        options = [self._build_option(week_start, week_end, existing, recipes, allergens, preferences, season, variant) for variant in range(3)]
        return WeeklyMealSuggestionsResponse(week_start=week_start, week_end=week_end, options=options)

    def _build_option(self, week_start, week_end, existing, recipes, allergens, preferences, season: str, variant: int) -> WeeklyMealSuggestionOption:
        suggestions: list[MealSuggestion] = []
        usage: Counter[int] = Counter()
        selected_ingredients: set[str] = set()
        preferred = {" ".join(tag.casefold().split()) for tag in preferences.preferred_tags}
        dinner_by_date: dict[date, MealSuggestion] = {}
        carried_meals: dict[tuple[date, MealType], MealSuggestion] = {}
        consecutive_sources: set[date] = set()
        planned_slots = sum(1 for offset in range(7) for meal_type in preferences.meal_types if (week_start + timedelta(days=offset), meal_type) not in existing)
        favorite_target = round(planned_slots * self.rating_target_percent / 100) if self.rating_filter_enabled else 0
        favorite_selected = 0
        for offset in range(7):
            meal_date = week_start + timedelta(days=offset)
            for meal_type in preferences.meal_types:
                if (meal_date, meal_type) in existing or not recipes:
                    continue
                carried = carried_meals.get((meal_date, meal_type))
                if carried is not None:
                    suggestions.append(carried)
                    if meal_type is MealType.DINNER:
                        dinner_by_date[meal_date] = carried
                    continue
                eligible = [recipe for recipe in recipes if self._allows_meal_type(recipe, meal_type)]
                if not eligible:
                    continue
                if favorite_selected < favorite_target:
                    favorites = [recipe for recipe in eligible if self._family_rating(recipe) >= self.rating_minimum]
                    if favorites:
                        eligible = favorites
                ranked = [self._rank(recipe, meal_type, preferred, usage[recipe.id], selected_ingredients, season, variant, offset) for recipe in eligible]
                ranked.sort(key=lambda value: (value[0], value[1]), reverse=True)
                best_score = ranked[0][0]
                # Keep every choice close to the best score, but rotate the two
                # alternative plans through that strong candidate pool. This
                # prevents "variety" and "seasonal" from collapsing into the
                # same week when recipe metadata has few seasonal labels.
                strong_candidates = [item for item in ranked if item[0] >= best_score - 30]
                if variant == 0 or len(strong_candidates) == 1:
                    selected_index = 0
                elif variant == 1:
                    selected_index = (offset + 1) % len(strong_candidates)
                else:
                    selected_index = (offset * 2 + 2) % len(strong_candidates)
                score, _, recipe, reasons = strong_candidates[selected_index]
                suggestion = MealSuggestion(
                    meal_date=meal_date, meal_type=meal_type,
                    recipe=PlannedRecipe(id=recipe.id, name=recipe.name, image_url=recipe.image_url, detected_allergens=allergens[recipe.id]),
                    score=score, reasons=reasons,
                )
                suggestions.append(suggestion)
                usage[recipe.id] += 1
                if self._family_rating(recipe) >= self.rating_minimum:
                    favorite_selected += 1
                selected_ingredients.update(self._ingredients(recipe))
                if meal_type is MealType.DINNER:
                    dinner_by_date[meal_date] = suggestion
                if preferences.include_leftover_lunches and recipe.servings and recipe.servings >= self.household_size * 2:
                    next_date = meal_date + timedelta(days=1)
                    next_slot = (next_date, meal_type)
                    if next_date <= week_end and next_slot not in existing and next_slot not in carried_meals:
                        carried_meals[next_slot] = MealSuggestion(meal_date=next_date, meal_type=meal_type, recipe=suggestion.recipe, score=score, reasons=[*reasons, "Uses extra portions from the previous day"], is_leftover=True, source_date=meal_date, source_meal_type=meal_type)
                        if meal_type is MealType.DINNER:
                            consecutive_sources.add(meal_date)

        if preferences.include_leftover_lunches:
            for source_date, dinner in dinner_by_date.items():
                if dinner.is_leftover or source_date in consecutive_sources or MealType.LUNCH not in preferences.meal_types:
                    continue
                target_date = source_date + timedelta(days=1)
                if target_date > week_end or (target_date, MealType.LUNCH) in existing:
                    continue
                dinner_recipe = next((recipe for recipe in recipes if recipe.id == dinner.recipe.id), None)
                if dinner_recipe is None or not dinner_recipe.servings or dinner_recipe.servings <= self.household_size:
                    continue
                suggestions.append(MealSuggestion(meal_date=target_date, meal_type=MealType.LUNCH, recipe=dinner.recipe, score=dinner.score, reasons=["Uses the previous dinner and avoids food waste"], is_leftover=True, source_date=source_date))

        suggestions.sort(key=lambda item: (item.meal_date, item.meal_type.value))
        titles = ["Best match", "More variety", "Seasonal mix"]
        focuses = ["Prioritizes selected tags and cooking time", "Changes the recipe rhythm and strongly avoids repeats", f"Favors {season} recipes while keeping your preferences"]
        return WeeklyMealSuggestionOption(id=f"option-{variant + 1}", title=titles[variant], focus=focuses[variant], suggestions=suggestions)

    def _rank(self, recipe: Recipe, meal_type: MealType, preferred: set[str], repeats: int, selected: set[str], season: str, variant: int, day_offset: int):
        labels = {tag.name.casefold() for tag in recipe.tags}
        labels.update(part.strip().casefold() for part in (recipe.category or "").split(",") if part.strip())
        labels.update(part.strip().casefold() for part in (recipe.cuisine or "").split(",") if part.strip())
        labels.update(recipe_type.name.casefold() for recipe_type in recipe.recipe_types)
        for ingredient in self._ingredients(recipe):
            labels.add(ingredient)
            labels.update(word for word in ingredient.replace("-", " ").split() if len(word) > 2)
        name = " ".join(recipe.name.casefold().split())
        labels.add(name)
        labels.update(name.replace("-", " ").split())
        reasons: list[str] = []
        score = 100 - repeats * 60
        if labels & _MEAL_WORDS[meal_type]:
            score += 30
            reasons.append(f"Matches {meal_type.value}")
        matching_tags = labels & preferred
        if matching_tags:
            score += 15 * len(matching_tags)
            reasons.append(f"Matches {', '.join(sorted(matching_tags))}")
        if name in preferred:
            score += 35
        overlap = self._ingredients(recipe) & selected
        if overlap:
            score += min(len(overlap), 5) * 2
            reasons.append("Reuses ingredients already on the list")
        if repeats == 0:
            reasons.append("Adds variety")
        if labels & _SEASON_WORDS[season]:
            score += (8, 6, 25)[variant]
            reasons.append(f"Fits {season}")
        if variant == 1:
            score -= repeats * 40
        family_rating = self._family_rating(recipe)
        if self.rating_filter_enabled and family_rating >= self.rating_minimum:
            score += 25
            reasons.append(f"Family rating {family_rating:.1f} stars")
        tie_break = -((recipe.id - day_offset - variant * 2) % 10000)
        return score, tie_break, recipe, reasons

    def _family_rating(self, recipe: Recipe) -> float:
        ratings = [item.rating for item in recipe.ratings if item.family_id == self.recipes.family_id]
        return sum(ratings) / len(ratings) if ratings else 0

    @staticmethod
    def _season(value: date) -> str:
        if value.month in {12, 1, 2}:
            return "winter"
        if value.month in {3, 4, 5}:
            return "spring"
        if value.month in {6, 7, 8}:
            return "summer"
        return "autumn"

    @staticmethod
    def _ingredients(recipe: Recipe) -> set[str]:
        return {item.ingredient.normalized_name if item.ingredient else item.raw_text.casefold() for item in recipe.ingredients}

    @staticmethod
    def _allows_meal_type(recipe: Recipe, meal_type: MealType) -> bool:
        if recipe.meal_types:
            return meal_type.value in recipe.meal_types
        labels = {tag.name.casefold() for tag in recipe.tags}
        labels.update(part.strip().casefold() for part in (recipe.category or "").split(",") if part.strip())
        recognized = {candidate for candidate, words in _MEAL_WORDS.items() if labels & words}
        return not recognized or meal_type in recognized
