import runpy
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text

import madplanner.models  # Register the complete existing schema.
from madplanner.db.base import Base


def test_spices_backfill_preserves_existing_types_and_is_repeatable() -> None:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    versions = Path(__file__).parents[1] / "migrations" / "versions"
    migration = runpy.run_path(str(versions / "20261208_43_add_spices_recipe_type.py"))
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO families (id, name) VALUES (1, 'First'), (2, 'Second')"))
        connection.execute(text("""
            INSERT INTO recipe_types (family_id, name, normalized_name, meal_type)
            VALUES (1, 'Custom Seasoning', 'custom seasoning', NULL), (2, 'SPICES', 'spices', 'lunch')
        """))

        with Operations.context(MigrationContext.configure(connection)):
            migration["upgrade"]()
            migration["upgrade"]()
            migration["downgrade"]()

        rows = connection.execute(text("""
            SELECT family_id, name, meal_type FROM recipe_types ORDER BY family_id, name
        """)).all()
        assert rows == [(1, "Custom Seasoning", None), (1, "Spices", None), (2, "SPICES", "lunch")]
