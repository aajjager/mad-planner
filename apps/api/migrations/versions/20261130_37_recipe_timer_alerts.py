"""Queue cooking timer alerts for subscribed devices."""
from alembic import op
import sqlalchemy as sa

revision = "20261130_37"
down_revision = "20261126_36"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "recipe_timer_alerts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("subscription_id", sa.Integer(), sa.ForeignKey("push_subscriptions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("session_id", sa.Integer(), sa.ForeignKey("user_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("family_id", sa.Integer(), sa.ForeignKey("families.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recipe_id", sa.Integer(), nullable=False),
        sa.Column("step", sa.Integer(), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_recipe_timer_alerts_due_at", "recipe_timer_alerts", ["due_at"])
    op.create_index("ix_recipe_timer_alerts_subscription_id", "recipe_timer_alerts", ["subscription_id"])


def downgrade():
    op.drop_table("recipe_timer_alerts")
