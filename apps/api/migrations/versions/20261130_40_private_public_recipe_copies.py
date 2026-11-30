"""Keep new public recipe imports as one private copy per family and source."""
import sqlalchemy as sa
from alembic import op

revision = "20261130_40"
down_revision = "20261130_38"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("recipes", sa.Column("imported_from_recipe_id", sa.Integer(), nullable=True))
    op.create_unique_constraint("uq_recipes_family_public_source", "recipes", ["family_id", "imported_from_recipe_id"])
    op.create_check_constraint("ck_recipes_imported_private", "recipes", "imported_from_recipe_id IS NULL OR NOT is_public")


def downgrade():
    op.drop_constraint("ck_recipes_imported_private", "recipes", type_="check")
    op.drop_constraint("uq_recipes_family_public_source", "recipes", type_="unique")
    op.drop_column("recipes", "imported_from_recipe_id")
