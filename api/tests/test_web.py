"""Serving the web UI, and the rules every response gives the browser."""

import mimetypes
import re
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from dockyard_api.config import get_settings
from dockyard_api.contract import CONTRACT_FILE, contract
from dockyard_api.main import create_app
from dockyard_api.routes.teams import MemberIn, TeamIn

PAGE = {"accept": "text/html,application/xhtml+xml"}  # what a browser sends when opening a page
INDEX = "<!doctype html><title>Dockyard</title>"
SECRET = "this file is next to the web folder, not in it"


@pytest.fixture
def web_dir(tmp_path: Path) -> Path:
    """A tiny built UI, with a file beside it that must never be served."""
    folder = tmp_path / "dist"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text(INDEX)
    (folder / "assets" / "app-3fa9c1.js").write_text("console.log('hello')")
    (tmp_path / "secret.txt").write_text(SECRET)
    return folder


@pytest.fixture
def web(web_dir: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """The API serving that UI."""
    monkeypatch.setenv("DOCKYARD_WEB_DIR", str(web_dir))
    get_settings.cache_clear()
    yield TestClient(create_app())
    get_settings.cache_clear()


@pytest.mark.parametrize("path", ["/", "/sign-in", "/teams/payments", "/no-such-page"])
def test_every_page_address_gets_the_page(web: TestClient, path: str):
    response = web.get(path, headers=PAGE)
    assert response.status_code == 200
    assert response.text == INDEX


def test_missing_files_and_unknown_api_addresses_are_404_not_the_page(web: TestClient):
    for path in ("/assets/gone.js", "/api/no-such-thing"):
        response = web.get(path)
        assert response.status_code == 404
        assert response.json() == {"detail": "Not Found"}


def attack(web: TestClient, path: str) -> str:
    """Request exactly this path, twice: as a script would and as a browser opening a page would."""
    answers = [web.get(f"http://testserver{path}", headers=headers) for headers in ({}, PAGE)]
    # The test client may tidy up addresses. Then the server never saw the attack at all.
    assert all(answer.request.url.raw_path.decode() == path for answer in answers)
    return "".join(answer.text for answer in answers)


@pytest.mark.parametrize(
    "path",
    [
        "/%2e%2e/secret.txt",
        "/..%2fsecret.txt",
        "/..%5csecret.txt",
        "/assets/%2e%2e/%2e%2e/secret.txt",
        "/assets/..%5c..%5csecret.txt",
        "//secret.txt",
        "//..%2fsecret.txt",
    ],
)
def test_files_outside_the_web_folder_are_never_served(web: TestClient, path: str):
    assert SECRET not in attack(web, path)


def test_absolute_paths_are_never_served(web: TestClient, web_dir: Path):
    secret = (web_dir.parent / "secret.txt").as_posix().lstrip("/")
    for path in (f"/{secret}", f"//{secret}", f"/{secret.replace('/', '%5c')}", f"/%2f{secret}"):
        assert SECRET not in attack(web, path)


def test_the_app_refuses_to_start_without_a_built_ui(
    web_dir: Path, monkeypatch: pytest.MonkeyPatch
):
    (web_dir / "index.html").unlink()
    monkeypatch.setenv("DOCKYARD_WEB_DIR", str(web_dir))
    get_settings.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="index.html"):
            create_app()
    finally:
        get_settings.cache_clear()


def test_every_kind_of_answer_carries_the_browser_rules(web: TestClient):
    answers = {
        "page": web.get("/", headers=PAGE),
        "script": web.get("/assets/app-3fa9c1.js"),
        "not signed in": web.get("/api/me"),
        "not found": web.get("/api/no-such-thing"),
        "refused by the origin check": web.post(
            "/auth/logout", headers={"origin": "https://evil.test"}
        ),
    }
    assert [answer.status_code for answer in answers.values()] == [200, 200, 401, 404, 403]
    for kind, answer in answers.items():
        policy = answer.headers["content-security-policy"].split("; ")
        assert "default-src 'none'" in policy, kind
        assert "script-src 'self'" in policy, kind
        assert "form-action 'none'" in policy, kind
        assert "frame-ancestors 'none'" in policy, kind
        assert not any("unsafe" in rule or "*" in rule or "http" in rule for rule in policy), kind
        assert answer.headers["x-content-type-options"] == "nosniff", kind


@pytest.mark.parametrize(
    ("name", "file_type"),
    [
        ("a.js", "text/javascript"),
        ("a.css", "text/css"),
        ("a.svg", "image/svg+xml"),
        ("a.webp", "image/webp"),
        ("a.woff2", "font/woff2"),
    ],
)
def test_files_have_the_right_type_on_every_computer(
    web_dir: Path, monkeypatch: pytest.MonkeyPatch, name: str, file_type: str
):
    mimetypes.add_type("text/plain", Path(name).suffix)  # a computer that is set up wrongly
    (web_dir / "assets" / name).write_bytes(b"x")
    monkeypatch.setenv("DOCKYARD_WEB_DIR", str(web_dir))
    get_settings.cache_clear()
    answer = TestClient(create_app()).get(f"/assets/{name}")
    get_settings.cache_clear()
    assert answer.headers["content-type"].split(";")[0] == file_type


def test_text_travels_compressed_and_pictures_as_they_are(web: TestClient, web_dir: Path):
    script, picture = b"console.log('hello');" * 1000, b"RIFF" + bytes(20_000)
    (web_dir / "assets" / "big-1a2b3c.js").write_bytes(script)
    (web_dir / "assets" / "gate-1a2b3c.webp").write_bytes(picture)

    answer = web.get("/assets/big-1a2b3c.js")
    assert answer.content == script  # the test client unpacks it, as a browser does
    assert answer.headers["content-encoding"] == "gzip"
    assert answer.headers["vary"] == "Accept-Encoding"  # caches must keep the two forms apart
    assert answer.num_bytes_downloaded < len(script) / 10

    plain = web.get("/assets/big-1a2b3c.js", headers={"accept-encoding": "identity"})
    assert plain.content == script and "content-encoding" not in plain.headers
    # Already compressed by its format. Packing it again costs time and saves nothing.
    assert "content-encoding" not in web.get("/assets/gate-1a2b3c.webp").headers


def test_what_may_be_cached(web: TestClient):
    def rule(path: str, **headers: str) -> str:
        return web.get(path, headers=headers).headers["cache-control"]

    assert "immutable" in rule("/assets/app-3fa9c1.js")
    assert rule("/", **PAGE) == "no-cache"
    assert rule("/api/me") == "no-store"
    # A file missing for a moment during an update must not stay missing for a year.
    assert rule("/assets/gone.js") == "no-cache"


def test_publicly_cached_files_never_carry_a_session_cookie(web: TestClient):
    """A shared cache would hand one person's session to everyone."""
    web.get("/auth/callback", follow_redirects=False)
    web.cookies.set("dockyard_session", "anything")
    assert "set-cookie" not in web.get("/assets/app-3fa9c1.js").headers


def test_the_contract_file_matches_the_api():
    assert CONTRACT_FILE.read_text(encoding="utf-8") == contract(), (
        "the API changed: run 'python -m dockyard_api.contract', then 'npm run types' in web/"
    )


def test_the_forms_check_the_same_rules_as_the_api():
    """Otherwise a form would refuse something allowed, or promise something that then fails."""
    rules = (CONTRACT_FILE.parents[1] / "web" / "src" / "rules.ts").read_text(encoding="utf-8")
    in_forms = dict(re.findall(r"export const (\w+) = /(.+)/;", rules))
    in_api = {
        "EMAIL": MemberIn.model_json_schema()["properties"]["email"]["pattern"],
        "TEAM_ADDRESS": TeamIn.model_json_schema()["properties"]["slug"]["pattern"],
    }
    assert in_forms == in_api
