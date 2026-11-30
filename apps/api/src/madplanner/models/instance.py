from sqlalchemy import String, Text
from sqlalchemy.orm import Mapped, mapped_column

from madplanner.db.base import Base


class InstanceSecret(Base):
    __tablename__ = "instance_secrets"

    name: Mapped[str] = mapped_column(String(64), primary_key=True)
    encrypted_value: Mapped[str] = mapped_column(Text)
