"""Add ingredient sections and recover headings already saved as ingredient rows."""

from itertools import groupby

from alembic import op
import sqlalchemy as sa

from madplanner.ingredient_sections import heading_rows

revision = "20261214_45"
down_revision = "20261208_44"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("recipe_ingredients", sa.Column("section", sa.String(120), nullable=True))
    connection = op.get_bind()
    rows = connection.execute(sa.text("""
        SELECT id, recipe_id, raw_text, quantity, quantity_max, unit_id, preparation, notes
        FROM recipe_ingredients ORDER BY recipe_id, position
    """)).mappings().all()
    for _, group in groupby(rows, key=lambda row: row["recipe_id"]):
        ingredients = list(group)
        headings = heading_rows([
            row["raw_text"] if all(row[field] is None or row[field] == "" for field in (
                "quantity", "quantity_max", "unit_id", "preparation", "notes",
            )) else "" for row in ingredients
        ])
        section = None
        for index, row in enumerate(ingredients):
            if index in headings:
                section = headings[index]
                # The heading survives as section metadata on the following ingredients.
                connection.execute(sa.text("DELETE FROM recipe_ingredients WHERE id = :id"), {"id": row["id"]})
            elif section is not None:
                connection.execute(sa.text("UPDATE recipe_ingredients SET section = :section WHERE id = :id"),
                                   {"id": row["id"], "section": section})


def downgrade() -> None:
    connection = op.get_bind()
    rows = connection.execute(sa.text("SELECT id, recipe_id, section FROM recipe_ingredients ORDER BY recipe_id, position")).mappings().all()
    for recipe_id, group in groupby(rows, key=lambda row: row["recipe_id"]):
        ingredients = list(group)
        if not any(row["section"] for row in ingredients):
            continue
        connection.execute(sa.text("UPDATE recipe_ingredients SET position = -position WHERE recipe_id = :recipe_id"),
                           {"recipe_id": recipe_id})
        position = 1
        previous = None
        for row in ingredients:
            name = row["section"]
            if name and name != previous:
                connection.execute(sa.text("""
                    INSERT INTO recipe_ingredients (recipe_id, position, raw_text) VALUES (:recipe_id, :position, :label)
                """), {"recipe_id": recipe_id, "position": position, "label": name + ":"})
                position += 1
            connection.execute(sa.text("UPDATE recipe_ingredients SET position = :position WHERE id = :id"),
                               {"position": position, "id": row["id"]})
            position += 1
            previous = name
    op.drop_column("recipe_ingredients", "section")
