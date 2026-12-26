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
from sqlalchemy import Engine, create_engine, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from dockyard_api import auth
from dockyard_api.config import Settings, get_settings
from dockyard_api.db import get_db
from dockyard_api.main import create_app
from dockyard_api.models import Membership, Role, Team, User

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


class Company:
    """Two teams. Bob runs "search"; everyone else is in "payments", except Carol the admin."""

    def __init__(self, db: Session, client: TestClient) -> None:
        self.db, self.client = db, client
        self.payments = Team(slug="payments", name="Payments", color=5)
        self.search = Team(slug="search", name="Search", color=0)
        self.people = {
            name: User(
                email=f"{name}@example.com", display_name=name.title(), subject=f"sub-{name}"
            )
            for name in ("vera", "devin", "mona", "bob", "carol")
        }
        self.people["carol"].is_platform_admin = True
        db.add_all([self.payments, self.search, *self.people.values()])
        for name, team, role in [
            ("vera", self.payments, Role.VIEWER),
            ("devin", self.payments, Role.DEVELOPER),
            ("mona", self.payments, Role.MAINTAINER),
            ("bob", self.search, Role.MAINTAINER),
        ]:
            db.add(Membership(user=self.people[name], team=team, role=role))
        db.flush()

    def call(self, who: str | None, method: str, path: str, **kwargs):
        """Send a request as this person (None: not signed in)."""
        overrides = self.client.app.dependency_overrides
        overrides.pop(auth.get_current_user, None)
        if who is not None:
            overrides[auth.get_current_user] = lambda: self.people[who]
        return self.client.request(method, path, **kwargs)

    def create_team(self, **changes):
        """Carol creates a team for Mona, unless the test says otherwise."""
        body = {"slug": "growth", "name": "Growth", "maintainer": "mona@example.com", **changes}
        return self.call("carol", "POST", "/api/teams", json=body)

    def role_of(self, who: str, team: Team) -> Role | None:
        pair = (Membership.user_id == self.people[who].id, Membership.team_id == team.id)
        return self.db.scalar(select(Membership.role).where(*pair))


@pytest.fixture
def company(db: Session, client: TestClient) -> Company:
    return Company(db, client)
