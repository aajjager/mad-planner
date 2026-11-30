from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
from threading import Event, Thread

from madplanner.api.router import api_router
from madplanner.core.config import get_settings
from madplanner.services.push import configured, run_dispatcher, run_recipe_timer_dispatcher


@asynccontextmanager
async def lifespan(app):
    stop = Event()
    threads = []
    if configured(get_settings()):
        for dispatcher in (run_dispatcher, run_recipe_timer_dispatcher):
            thread = Thread(target=dispatcher, args=(stop, get_settings()), daemon=True)
            thread.start()
            threads.append(thread)
    yield
    stop.set()
    for thread in threads:
        # Do not block shutdown on a slow network request. The daemon exits with API.
        thread.join(timeout=1)


def create_app() -> FastAPI:
    app = FastAPI(
        lifespan=lifespan,
        title="Mad Planner API",
        version="0.1.0",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )
    app.include_router(api_router, prefix="/api/v1")
    app.mount("/media", StaticFiles(directory=get_settings().media_root, check_dir=False), name="media")
    return app


app = create_app()
