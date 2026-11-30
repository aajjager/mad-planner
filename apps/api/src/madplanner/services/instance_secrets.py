from typing import Literal

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from madplanner.core.config import Settings
from madplanner.models.instance import InstanceSecret

_OPENAI_KEY = "openai_api_key"
OpenAIKeySource = Literal["saved", "environment", "none", "unreadable"]


def instance_cipher(settings: Settings) -> Fernet | None:
    key = settings.mfa_encryption_key
    if key:
        try:
            return Fernet(key.get_secret_value())
        except (TypeError, ValueError):
            pass
    return None


def openai_key(db: Session, settings: Settings) -> tuple[str | None, OpenAIKeySource]:
    saved = db.get(InstanceSecret, _OPENAI_KEY)
    if saved is not None:
        cipher = instance_cipher(settings)
        if cipher is not None:
            try:
                return cipher.decrypt(saved.encrypted_value.encode()).decode(), "saved"
            except (InvalidToken, UnicodeError):
                pass
        return None, "unreadable"

    env_key = settings.openai_api_key
    value = env_key.get_secret_value().strip() if env_key else ""
    return (value, "environment") if value else (None, "none")


def save_openai_key(db: Session, cipher: Fernet, value: str) -> None:
    encrypted = cipher.encrypt(value.encode()).decode()
    db.merge(InstanceSecret(name=_OPENAI_KEY, encrypted_value=encrypted))
    try:
        db.commit()
    except IntegrityError:
        # A second administrator may have saved the first key concurrently.
        db.rollback()
        db.execute(update(InstanceSecret).where(InstanceSecret.name == _OPENAI_KEY)
                   .values(encrypted_value=encrypted))
        db.commit()


def remove_openai_key(db: Session) -> None:
    saved = db.get(InstanceSecret, _OPENAI_KEY)
    if saved is not None:
        db.delete(saved)
        db.commit()
