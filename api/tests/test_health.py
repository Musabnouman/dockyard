from fastapi.testclient import TestClient

from dockyard_api import __version__
from dockyard_api.config import Settings, get_settings
from dockyard_api.main import create_app


def make_client(**settings: str) -> TestClient:
    """A test client whose settings we control, instead of the real environment."""
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(**settings)
    return TestClient(app)


def test_healthz_reports_ok():
    response = make_client().get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz_reports_ready():
    response = make_client().get("/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_version_shows_build_and_environment():
    response = make_client(environment="test").get("/api/version")
    assert response.status_code == 200
    assert response.json() == {"version": __version__, "environment": "test"}


def test_unknown_path_is_404():
    assert make_client().get("/no-such-page").status_code == 404
