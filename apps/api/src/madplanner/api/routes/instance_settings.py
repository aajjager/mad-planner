import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from madplanner.api.routes.auth import require_system_admin
from madplanner.core.config import get_settings
from madplanner.db.session import get_session
from madplanner.services.auth import AuthContext
from madplanner.services.instance_secrets import instance_cipher, openai_key, remove_openai_key, save_openai_key

router = APIRouter(prefix="/admin", tags=["administration"])
Admin = Annotated[AuthContext, Depends(require_system_admin)]
Db = Annotated[Session, Depends(get_session)]


def _status(db: Session, response: Response):
    settings = get_settings()
    _, source = openai_key(db, settings)
    response.headers["Cache-Control"] = "no-store"
    return {"source": source, "can_save": instance_cipher(settings) is not None}


@router.get("/openai")
def openai_status(_: Admin, db: Db, response: Response):
    return _status(db, response)


@router.put("/openai")
async def set_openai_key(request: Request, _: Admin, db: Db, response: Response):
    cipher = instance_cipher(get_settings())
    if cipher is None:
        raise HTTPException(503, "Instance encryption is not configured")
    # Parse manually to keep submitted credentials out of validation responses.
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > 4096:
            raise HTTPException(413, "API key request is too large")
        content.extend(chunk)
    try:
        body = json.loads(content)
    except (ValueError, UnicodeError):
        body = None
    value = body.get("key") if isinstance(body, dict) else None
    value = value.strip() if isinstance(value, str) else ""
    if not value or len(value) > 512 or any(not 33 <= ord(character) <= 126 for character in value):
        raise HTTPException(422, "Enter a valid API key")
    save_openai_key(db, cipher, value)
    return _status(db, response)


@router.delete("/openai")
def clear_openai_key(_: Admin, db: Db, response: Response):
    remove_openai_key(db)
    return _status(db, response)
