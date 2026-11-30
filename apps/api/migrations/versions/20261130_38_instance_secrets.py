"""Store encrypted server-side settings for this instance."""
from alembic import op
import sqlalchemy as sa

revision = "20261130_38"
down_revision = "20261126_36"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "instance_secrets",
        sa.Column("name", sa.String(64), primary_key=True),
        sa.Column("encrypted_value", sa.Text(), nullable=False),
    )


def downgrade():
    op.drop_table("instance_secrets")
