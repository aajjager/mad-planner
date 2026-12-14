from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from madplanner.api.routes.auth import require_auth
from madplanner.db.session import get_session
from madplanner.models import Recipe
from madplanner.repositories.recipes import RecipeRepository
from madplanner.schemas.achievements import AchievementsResponse, CookingStatus, TrackLeaderboard
from madplanner.services.achievements import achievement_celebration, achievements, is_cooked, mark_cooked, track_leaderboard
from madplanner.services.auth import AuthContext

router = APIRouter(tags=["achievements"])
SignedIn = Annotated[AuthContext, Depends(require_auth)]
Database = Annotated[Session, Depends(get_session)]


@router.get("/achievements", response_model=AchievementsResponse)
def get_achievements(context: SignedIn, session: Database) -> AchievementsResponse:
    return achievements(session, context.user.id)


@router.get("/achievements/leaderboard", response_model=TrackLeaderboard)
def get_leaderboard(context: SignedIn, session: Database, kind: str = "all", criterion: str = "all") -> TrackLeaderboard:
    try:
        return track_leaderboard(session, kind, criterion)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


def _visible_recipe(recipe_id: int, context: AuthContext, session: Session) -> Recipe:
    recipe = RecipeRepository(session, context.family.id).get(recipe_id)
    if recipe is None:
        raise HTTPException(status_code=404, detail="Recipe not found")
    return recipe


@router.get("/recipes/{recipe_id}/cooked", response_model=CookingStatus)
def get_cooked(recipe_id: int, context: SignedIn, session: Database) -> CookingStatus:
    recipe = _visible_recipe(recipe_id, context, session)
    return CookingStatus(cooked=is_cooked(session, context.family.id, context.user.id, recipe))


@router.put("/recipes/{recipe_id}/cooked", response_model=CookingStatus)
def put_cooked(recipe_id: int, response: Response, context: SignedIn, session: Database) -> CookingStatus:
    recipe = _visible_recipe(recipe_id, context, session)
    activity = mark_cooked(session, context.family.id, context.user.id, recipe)
    if celebration := achievement_celebration(session, activity):
        response.headers["X-Achievement-Celebration"] = celebration
    return CookingStatus(cooked=True)
