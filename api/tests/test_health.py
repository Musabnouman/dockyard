import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from dockyard_api import __version__
from dockyard_api.config import get_settings
from dockyard_api.db import get_db, get_engine
from dockyard_api.main import create_app


def test_healthz_reports_ok(client: TestClient):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz_reports_ready_when_the_database_answers(client: TestClient):
    response = client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_readyz_reports_503_when_the_database_is_down():
    # An address where no database listens: port 1 on this machine.
    dead = create_engine(
        "postgresql+psycopg://nobody@127.0.0.1:1/none", connect_args={"connect_timeout": 2}
    )

    def dead_db():
        with Session(dead) as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_db] = dead_db
    response = TestClient(app).get("/readyz")
    dead.dispose()
    assert response.status_code == 503
    assert response.json() == {"detail": "database unavailable"}


def test_readyz_gives_up_quickly_on_a_database_that_never_answers(
    monkeypatch: pytest.MonkeyPatch,
):
    """The slow failure: packets to 10.255.255.1 are dropped, not refused, so without a
    connect timeout the check hangs until the operating system gives up."""
    monkeypatch.setenv("DOCKYARD_DATABASE_URL", "postgresql+psycopg://nobody@10.255.255.1:5432/x")
    get_settings.cache_clear()
    get_engine.cache_clear()
    try:
        started = time.monotonic()
        response = TestClient(create_app()).get("/readyz")  # uses the app's real engine settings
        elapsed = time.monotonic() - started
    finally:
        get_engine().dispose()
        get_settings.cache_clear()
        get_engine.cache_clear()
    assert response.status_code == 503
    if elapsed < 2:
        pytest.skip("This network refuses 10.255.255.1 at once, so the timeout was not exercised.")
    # Measured on the dev laptop: about 3.0 s with the 3-second limit, 5.7 s without it
    # (and about 21 s on a typical network). 4.5 s separates the two.
    assert elapsed < 4.5


def test_version_shows_build_and_environment(client: TestClient):
    assert client.get("/api/version").json() == {"version": __version__, "environment": "test"}


def test_unknown_path_is_404(client: TestClient):
    assert client.get("/no-such-page").status_code == 404
