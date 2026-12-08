from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from madplanner.db.base import Base


class RecipeActivity(Base):
    __tablename__ = "recipe_activities"
    __table_args__ = (
        UniqueConstraint("family_id", "user_id", "kind", "activity_key", name="uq_recipe_activity_event"),
        CheckConstraint("kind IN ('added', 'cooked')", name="ck_recipe_activity_kind"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    family_id: Mapped[int] = mapped_column(ForeignKey("families.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # Keep credit and the original recipe identity when a recipe is deleted.
    recipe_id: Mapped[int] = mapped_column(Integer, index=True)
    kind: Mapped[str] = mapped_column(String(12))
    activity_key: Mapped[str] = mapped_column(String(64))
    imported: Mapped[bool] = mapped_column(Boolean, default=False)
    criteria: Mapped[list[str]] = mapped_column(JSON)
