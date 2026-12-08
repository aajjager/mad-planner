"""Add Spices to existing families without changing saved recipe types."""

from alembic import op
from sqlalchemy import text

revision = "20261208_43"
down_revision = "20261201_42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(text("""
        INSERT INTO recipe_types (family_id, name, normalized_name, meal_type)
        SELECT families.id, 'Spices', 'spices', NULL
        FROM families
        WHERE NOT EXISTS (
            SELECT 1 FROM recipe_types
            WHERE recipe_types.family_id = families.id
                AND recipe_types.normalized_name = 'spices'
        )
    """))


def downgrade() -> None:
    # Keep the type so recipes assigned to it remain valid after a downgrade.
    pass
