from fastapi import APIRouter

from madplanner.api.routes.auth import router as auth_router
from madplanner.api.routes.push import router as push_router
from madplanner.api.routes.health import router as health_router
from madplanner.api.routes.implementations import router as implementations_router
from madplanner.api.routes.instance_settings import router as instance_settings_router
from madplanner.api.routes.grocery import router as grocery_router
from madplanner.api.routes.recipe_imports import router as recipe_imports_router
from madplanner.api.routes.recipe_photos import router as recipe_photos_router
from madplanner.api.routes.planner import router as planner_router
from madplanner.api.routes.recipes import router as recipes_router
from madplanner.api.routes.recipe_scans import router as recipe_scans_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(push_router)
api_router.include_router(implementations_router)
api_router.include_router(instance_settings_router)
api_router.include_router(health_router)
api_router.include_router(grocery_router)
api_router.include_router(recipe_imports_router)
api_router.include_router(recipe_photos_router)
api_router.include_router(planner_router)
api_router.include_router(recipes_router)
api_router.include_router(recipe_scans_router)
