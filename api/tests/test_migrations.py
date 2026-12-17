"""The migrations and models.py must describe exactly the same database."""

from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from sqlalchemy import Engine, inspect

from dockyard_api.models import Base

API_DIR = Path(__file__).resolve().parents[1]


def config_for(connection) -> Config:
    config = Config(str(API_DIR / "alembic.ini"))
    config.attributes["connection"] = connection
    return config


def test_models_and_migrations_agree(engine: Engine):
    """Fails when someone changes models.py and forgets the migration, or the other way round."""
    with engine.connect() as connection:
        differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
    assert differences == []


def test_migrations_can_be_undone_and_redone(engine: Engine):
    with engine.begin() as connection:
        command.downgrade(config_for(connection), "base")
        assert set(inspect(connection).get_table_names()) == {"alembic_version"}
        command.upgrade(config_for(connection), "head")
        assert {"users", "teams", "memberships"} <= set(inspect(connection).get_table_names())
