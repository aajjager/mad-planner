"""Allow each account to turn off meal-plan reminders."""

import sqlalchemy as sa
from alembic import op

revision = "20261201_42"
down_revision = "20261130_41"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "users",
        sa.Column("meal_plan_reminders_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
    )


def downgrade():
    op.drop_column("users", "meal_plan_reminders_enabled")
