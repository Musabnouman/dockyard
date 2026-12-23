"""Shared test fixtures.

Tests run against a real PostgreSQL database (dockyard_test) built by the Alembic migrations,
so what is tested is what production runs. Start it first with: python scripts/dev.py --services
"""

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from dockyard_api.config import Settings, get_settings
from dockyard_api.db import get_db
from dockyard_api.main import create_app

API_DIR = Path(__file__).resolve().parents[1]
load_dotenv(API_DIR / ".env")
# The app refuses to start without a session key; tests get a throwaway one.
os.environ.setdefault("DOCKYARD_SESSION_SECRET", "test-only-session-secret-0123456789abcdef")


def alembic_config(connection) -> Config:
    """Alembic settings that make migrations run on the given connection."""
    config = Config(str(API_DIR / "alembic.ini"))
    config.attributes["connection"] = connection
    return config


@pytest.fixture(scope="session")
def engine() -> Iterator[Engine]:
    url = os.environ.get("DOCKYARD_TEST_DATABASE_URL")
    if not url:
        pytest.exit(
            "DOCKYARD_TEST_DATABASE_URL is not set. Run: python scripts/dev.py --services", 2
        )
    engine = create_engine(url)
    try:
        with engine.connect():
            pass
    except OperationalError as error:
        pytest.exit(f"Test database unreachable. Run: python scripts/dev.py --services\n{error}", 2)
    # Start from an empty schema and build it with the real migrations.
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
        command.upgrade(alembic_config(connection), "head")
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    """A session whose changes are rolled back after each test, so tests never share data."""
    with engine.connect() as connection:
        transaction = connection.begin()
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()


@pytest.fixture
def client(db: Session) -> TestClient:
    """The API, wired to the test session and to test settings."""
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_settings] = lambda: Settings(environment="test")
    return TestClient(app)
