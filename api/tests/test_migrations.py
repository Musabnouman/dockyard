"""The migrations and models.py must describe exactly the same database."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from sqlalchemy import CheckConstraint, Engine, inspect, text
from sqlalchemy.exc import IntegrityError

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


def test_models_and_migrations_agree_on_check_rules(engine: Engine):
    """Alembic's comparison above does not look at CHECK rules, so compare those by name."""
    with engine.connect() as connection:
        for table in Base.metadata.sorted_tables:
            in_models = {c.name for c in table.constraints if isinstance(c, CheckConstraint)}
            in_database = {c["name"] for c in inspect(connection).get_check_constraints(table.name)}
            assert in_models == in_database, table.name


def old_database_with(connection, *emails: str) -> None:
    """Go back to migration 0001 and add people the way they could be stored then."""
    command.downgrade(config_for(connection), "0001")
    for email in emails:
        connection.execute(
            text("INSERT INTO users (id, email, display_name) VALUES (gen_random_uuid(), :e, 'x')"),
            {"e": email},
        )


def test_0002_rewrites_existing_emails_in_lowercase(engine: Engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        old_database_with(connection, "Alice@Example.com", "bob@example.com")
        command.upgrade(config_for(connection), "head")
        emails = connection.scalars(text("SELECT email FROM users ORDER BY email")).all()
        transaction.rollback()
    assert emails == ["alice@example.com", "bob@example.com"]


def test_0002_stops_when_two_people_share_an_address(engine: Engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        old_database_with(connection, "Alice@example.com", "alice@example.com")
        with pytest.raises(IntegrityError, match="uq_users_email"):
            command.upgrade(config_for(connection), "head")
        transaction.rollback()


def test_0004_gives_teams_from_before_different_colours(engine: Engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        command.downgrade(config_for(connection), "0003")
        for number in range(9):
            connection.execute(
                text(
                    "INSERT INTO teams (id, slug, name, created_at) VALUES "
                    "(gen_random_uuid(), :slug, 'x', now() + :number * interval '1 day')"
                ),
                {"slug": f"team-{number}", "number": number},
            )
        command.upgrade(config_for(connection), "head")
        colors = connection.scalars(text("SELECT color FROM teams ORDER BY created_at")).all()
        transaction.rollback()
    assert colors == [0, 1, 2, 3, 4, 5, 6, 7, 0]


def test_two_copies_can_start_at_the_same_moment(engine: Engine):
    """In the cluster every new copy first brings the database up to date, so two can collide."""
    name = "dockyard_test_two_copies"
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as admin:
        admin.execute(text(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)"))
        admin.execute(text(f"CREATE DATABASE {name}"))
        try:
            url = engine.url.set(database=name).render_as_string(hide_password=False)
            copies = [
                subprocess.Popen(
                    [sys.executable, "-m", "alembic", "upgrade", "head"],
                    cwd=API_DIR,
                    env={**os.environ, "DOCKYARD_DATABASE_URL": url, "PYTHONPATH": "src"},
                    stderr=subprocess.PIPE,
                    text=True,
                )
                for _ in range(3)
            ]
            problems = [copy.communicate(timeout=60)[1] for copy in copies]
            assert [copy.returncode for copy in copies] == [0, 0, 0], problems
        finally:
            admin.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))


def test_migrations_can_be_undone_and_redone(engine: Engine):
    with engine.begin() as connection:
        command.downgrade(config_for(connection), "base")
        assert set(inspect(connection).get_table_names()) == {"alembic_version"}
        command.upgrade(config_for(connection), "head")
        assert {"users", "teams", "memberships"} <= set(inspect(connection).get_table_names())
