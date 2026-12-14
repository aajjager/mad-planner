from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl, model_validator

from madplanner.models.ingredient import UnitDimension
from madplanner.schemas.allergens import Allergen

RecipeMealType = Literal["breakfast", "lunch", "dinner"]


class UnitInput(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    symbol: str = Field(min_length=1, max_length=20)
    dimension: UnitDimension


class RecipeIngredientInput(BaseModel):
    raw_text: str = Field(min_length=1)
    section: str | None = Field(default=None, max_length=120)
    ingredient_name: str | None = Field(default=None, min_length=1, max_length=200)
    quantity: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=4)
    quantity_max: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=4)
    unit: UnitInput | None = None
    preparation: str | None = Field(default=None, max_length=200)
    notes: str | None = None

    @model_validator(mode="after")
    def validate_quantity_range(self) -> "RecipeIngredientInput":
        if self.quantity is not None and self.quantity_max is not None and self.quantity_max < self.quantity:
            raise ValueError("quantity_max must be greater than or equal to quantity")
        return self


class RecipeInstructionInput(BaseModel):
    text: str = Field(min_length=1)


class RecipeWrite(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    description: str | None = None
    image_url: HttpUrl | None = None
    source_url: HttpUrl | None = None
    author: str | None = Field(default=None, max_length=200)
    servings: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    preparation_time_minutes: int | None = Field(default=None, ge=0)
    cooking_time_minutes: int | None = Field(default=None, ge=0)
    total_time_minutes: int | None = Field(default=None, ge=0)
    cuisine: str | None = Field(default=None, max_length=100)
    category: str | None = Field(default=None, max_length=100)
    nutrition: dict | None = None
    tags: list[str] = Field(default_factory=list, max_length=20)
    meal_types: list[RecipeMealType] = Field(default_factory=list, max_length=3)
    recipe_types: list[str] = Field(default_factory=list, max_length=10)
    ingredients: list[RecipeIngredientInput] = Field(default_factory=list)
    instructions: list[RecipeInstructionInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def normalize_tags(self) -> "RecipeWrite":
        unique: dict[str, str] = {}
        for tag in self.tags:
            cleaned = " ".join(tag.strip().split())
            if not cleaned:
                continue
            if len(cleaned) > 60:
                raise ValueError("tags must be 60 characters or fewer")
            unique.setdefault(cleaned.casefold(), cleaned)
        self.tags = list(unique.values())
        return self


class RecipeCreate(RecipeWrite):
    import_kind: Literal["website", "cookbook", "scan"] | None = None
    request_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")


class RecipeIngredientResponse(BaseModel):
    id: int
    position: int
    raw_text: str
    section: str | None = None
    ingredient_name: str | None
    quantity: Decimal | None
    quantity_max: Decimal | None
    unit: UnitInput | None
    preparation: str | None
    notes: str | None


class RecipeInstructionResponse(BaseModel):
    id: int
    position: int
    text: str


class RecipeResponse(BaseModel):
    id: int
    name: str
    description: str | None
    image_url: str | None
    source_url: str | None
    author: str | None
    servings: Decimal | None
    preparation_time_minutes: int | None
    cooking_time_minutes: int | None
    total_time_minutes: int | None
    cuisine: str | None
    category: str | None
    nutrition: dict | None
    tags: list[str]
    meal_types: list[RecipeMealType]
    recipe_types: list[str]
    family_rating: float | None
    rating_count: int
    my_rating: int | None
    owned_by_current_family: bool
    owner_family_name: str | None
    is_public: bool
    imported_from_public: bool = False
    saved_copy_id: int | None = None
    ingredients: list[RecipeIngredientResponse]
    detected_allergens: list[Allergen] = Field(default_factory=list)
    instructions: list[RecipeInstructionResponse]
    created_at: datetime
    updated_at: datetime


class RecipeTypesUpdate(BaseModel):
    recipe_types: list[str] = Field(max_length=10)


class RecipeMealTypesUpdate(BaseModel):
    meal_types: list[RecipeMealType] = Field(max_length=3)

    @model_validator(mode="after")
    def remove_duplicates(self) -> "RecipeMealTypesUpdate":
        self.meal_types = list(dict.fromkeys(self.meal_types))
        return self


class RecipeTagsUpdate(BaseModel):
    tags: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def normalize_tags(self) -> "RecipeTagsUpdate":
        unique: dict[str, str] = {}
        for tag in self.tags:
            cleaned = " ".join(tag.strip().split())
            if not cleaned:
                continue
            if len(cleaned) > 60:
                raise ValueError("tags must be 60 characters or fewer")
            unique.setdefault(cleaned.casefold(), cleaned)
        self.tags = list(unique.values())
        return self


class RecipeRatingUpdate(BaseModel):
    rating: int | None = Field(default=None, ge=1, le=5)


class RecipeVisibilityUpdate(BaseModel):
    is_public: bool


class RecipeMetadataSuggestions(BaseModel):
    tags: list[str]
    meal_types: list[RecipeMealType]
    cuisine: str | None = None


class RecipeBulkUpdate(BaseModel):
    recipe_ids: list[int] = Field(min_length=1, max_length=200)
    is_public: bool | None = None
    add_tags: list[str] = Field(default_factory=list, max_length=20)
    remove_tags: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def normalize(self) -> "RecipeBulkUpdate":
        self.recipe_ids = list(dict.fromkeys(self.recipe_ids))
        for field in ("add_tags", "remove_tags"):
            unique: dict[str, str] = {}
            for tag in getattr(self, field):
                cleaned = " ".join(tag.strip().split())
                if cleaned:
                    if len(cleaned) > 60:
                        raise ValueError("tags must be 60 characters or fewer")
                    unique.setdefault(cleaned.casefold(), cleaned)
            setattr(self, field, list(unique.values()))
        if self.is_public is None and not self.add_tags and not self.remove_tags:
            raise ValueError("Choose at least one bulk change")
        return self
