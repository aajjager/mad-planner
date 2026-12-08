"""Persist recipe activity for achievements."""

import sqlalchemy as sa
from alembic import op

revision = "20261208_44"
down_revision = "20261208_43"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "recipe_activities",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("family_id", sa.Integer(), sa.ForeignKey("families.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("recipe_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("activity_key", sa.String(64), nullable=False),
        sa.Column("imported", sa.Boolean(), nullable=False),
        sa.Column("criteria", sa.JSON(), nullable=False),
        sa.UniqueConstraint("family_id", "user_id", "kind", "activity_key", name="uq_recipe_activity_event"),
        sa.CheckConstraint("kind IN ('added', 'cooked')", name="ck_recipe_activity_kind"),
    )
    op.create_index("ix_recipe_activities_family_id", "recipe_activities", ["family_id"])
    op.create_index("ix_recipe_activities_recipe_id", "recipe_activities", ["recipe_id"])


def downgrade() -> None:
    op.drop_table("recipe_activities")
