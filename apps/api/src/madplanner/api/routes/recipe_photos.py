import asyncio
import json
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from madplanner.api.routes.auth import require_recipe_editor
from madplanner.core.config import get_settings
from madplanner.db.session import get_session
from madplanner.services.auth import AuthContext
from madplanner.services.instance_secrets import openai_key
from madplanner.services.recipe_photos import (
    MAX_UPLOAD_BYTES,
    SUPPORTED_IMAGES,
    RecipePhotoGenerationError,
    generate_recipe_photo_variants,
    prepare_recipe_photo,
)

router = APIRouter(prefix="/recipe-photos", tags=["recipes"])
RecipeEditor = Annotated[AuthContext, Depends(require_recipe_editor)]
_running_editors: set[int] = set()


@router.get("/options")
def photo_options(_: RecipeEditor, db: Annotated[Session, Depends(get_session)]):
    key, _ = openai_key(db, get_settings())
    return {"ai_available": bool(key)}


async def _stream_variants(api_key: str, photo: bytes, editor_id: int) -> AsyncIterator[bytes]:
    if editor_id in _running_editors:
        yield b'{"error":"generation_in_progress"}'
        return
    _running_editors.add(editor_id)
    request = asyncio.create_task(generate_recipe_photo_variants(api_key, photo))
    try:
        # JSON allows whitespace before the result. Keep the reverse proxy
        # connection active while the image service is working.
        while not request.done():
            yield b" " * 1024 + b"\n"
            await asyncio.wait({request}, timeout=10)
        yield json.dumps({"variants": request.result()}).encode()
    except RecipePhotoGenerationError as error:
        yield json.dumps({"error": error.code}).encode()
    except RuntimeError:
        yield b'{"error":"generation_failed"}'
    finally:
        _running_editors.discard(editor_id)
        if not request.done():
            request.cancel()
            await asyncio.gather(request, return_exceptions=True)


@router.post("/variants")
async def photo_variants(request: Request, editor: RecipeEditor, db: Annotated[Session, Depends(get_session)]):
    key, _ = openai_key(db, get_settings())
    if not key:
        raise HTTPException(503, "ChatGPT photo variants are not configured")
    if request.headers.get("content-type", "").split(";", 1)[0].lower() not in SUPPORTED_IMAGES:
        raise HTTPException(415, "Use a JPEG, PNG or WebP photo")
    editor_id = editor.user.id
    # Authentication is complete, so don't hold its connection while waiting for images.
    db.close()
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Recipe images must be 10 MB or smaller")
        content.extend(chunk)
    try:
        photo = await run_in_threadpool(prepare_recipe_photo, bytes(content))
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    return StreamingResponse(
        _stream_variants(key, photo, editor_id),
        media_type="application/json",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store, no-transform"},
    )
