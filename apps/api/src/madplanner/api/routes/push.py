import hashlib
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from madplanner.api.routes.auth import require_auth
from madplanner.core.config import get_settings
from madplanner.db.session import get_session
from madplanner.models import UserSession
from madplanner.models.push import PushSubscription, RecipeTimerAlert
from madplanner.services.auth import AuthContext
from madplanner.services.push import RECIPE_ALERT_MAX_AGE, configured, validate_endpoint, validate_keys

router = APIRouter(prefix='/push', tags=['notifications'])
Db = Annotated[Session, Depends(get_session)]
Auth = Annotated[AuthContext, Depends(require_auth)]


class Keys(BaseModel):
    p256dh: str = Field(min_length=80, max_length=100)
    auth: str = Field(min_length=20, max_length=30)


class Subscription(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2048)
    keys: Keys


class Endpoint(BaseModel):
    endpoint: str = Field(max_length=2048)


class TimerAlert(Endpoint):
    seconds: int = Field(ge=1, le=7 * 24 * 3600)
    reschedule: bool = False
    recipe_id: int = Field(ge=1, le=2147483647)
    step: int = Field(ge=0, le=2147483647)


@router.get('/config')
def config(_: Auth):
    settings = get_settings()
    enabled = configured(settings)
    return {'enabled': enabled, 'public_key': settings.push_vapid_public_key if enabled else None}


@router.post('/status')
def subscription_status(data: Endpoint, db: Db, context: Auth):
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint_hash == hashlib.sha256(data.endpoint.encode()).hexdigest(), PushSubscription.session_id == context.session.id))
    return {'subscribed': row is not None}


@router.post('/subscriptions', status_code=201)
def subscribe(data: Subscription, db: Db, context: Auth):
    if not configured(get_settings()):
        raise HTTPException(503, 'Background push has not been configured by the administrator')
    try:
        validate_endpoint(data.endpoint)
        validate_keys(data.keys.p256dh, data.keys.auth)
    except ValueError:
        raise HTTPException(422, 'Unsupported browser endpoint or invalid subscription keys') from None
    digest = hashlib.sha256(data.endpoint.encode()).hexdigest()
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint_hash == digest))
    if row and row.session_id != context.session.id and (row.p256dh != data.keys.p256dh or row.auth != data.keys.auth):
        raise HTTPException(409, 'This browser subscription is already registered')
    if not row:
        count = db.scalar(select(func.count()).select_from(PushSubscription).join(UserSession).where(UserSession.user_id == context.user.id))
        if count >= 20:
            raise HTTPException(409, 'Too many registered notification devices')
        row = PushSubscription(endpoint_hash=digest, endpoint=data.endpoint, session_id=context.session.id, p256dh=data.keys.p256dh, auth=data.keys.auth, sent={})
        db.add(row)
    elif row.session_id != context.session.id:
        # A new login on the same physical browser must not retain prior-user history.
        row.session_id = context.session.id
        row.sent = {}
    db.commit()
    return {'subscribed': True}


@router.delete('/subscriptions', status_code=204)
def unsubscribe(data: Endpoint, db: Db, context: Auth):
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint_hash == hashlib.sha256(data.endpoint.encode()).hexdigest(), PushSubscription.session_id == context.session.id))
    if row:
        db.delete(row)
        db.commit()


@router.put('/recipe-timers/{timer_id}', status_code=204)
def schedule_recipe_timer(timer_id: UUID, data: TimerAlert, db: Db, context: Auth):
    if not configured(get_settings()) or not context.user.browser_notifications_enabled:
        raise HTTPException(409, 'Background notifications are disabled')
    subscription_id = db.scalar(select(PushSubscription.id).where(
        PushSubscription.endpoint_hash == hashlib.sha256(data.endpoint.encode()).hexdigest(),
        PushSubscription.session_id == context.session.id,
    ).with_for_update())
    if subscription_id is None:
        raise HTTPException(404, 'Notification device not registered')
    key = str(timer_id)
    existing = db.get(RecipeTimerAlert, key)
    now = datetime.now(UTC)
    # Give a visible app time to acknowledge expiry before sending a background alert.
    due_at = now + timedelta(seconds=data.seconds + 3)
    if existing is not None:
        if existing.subscription_id != subscription_id or existing.session_id != context.session.id:
            raise HTTPException(404, 'Timer does not belong to this device')
        if not data.reschedule:
            return
        # A delivery may have removed the original deadline while this request was running.
        updated = db.execute(update(RecipeTimerAlert).where(
            RecipeTimerAlert.id == key, RecipeTimerAlert.subscription_id == subscription_id,
            RecipeTimerAlert.session_id == context.session.id,
        ).values(due_at=due_at)).rowcount
        if updated:
            db.commit()
            return
        db.expunge(existing)
    pending = db.scalar(select(func.count()).select_from(RecipeTimerAlert).where(
        RecipeTimerAlert.subscription_id == subscription_id,
        RecipeTimerAlert.due_at > now - RECIPE_ALERT_MAX_AGE,
    ))
    if pending >= 30:
        raise HTTPException(429, 'Too many pending timer alerts')
    db.add(RecipeTimerAlert(id=key, subscription_id=subscription_id, session_id=context.session.id, family_id=context.session.active_family_id,
                            recipe_id=data.recipe_id, step=data.step, due_at=due_at))
    db.commit()


@router.delete('/recipe-timers/{timer_id}', status_code=204)
def cancel_recipe_timer(timer_id: UUID, db: Db, context: Auth):
    subscriptions = select(PushSubscription.id).where(PushSubscription.session_id == context.session.id)
    db.execute(delete(RecipeTimerAlert).where(
        RecipeTimerAlert.id == str(timer_id), RecipeTimerAlert.session_id == context.session.id,
        RecipeTimerAlert.subscription_id.in_(subscriptions),
    ))
    db.commit()
