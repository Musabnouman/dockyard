"""End-to-end sign-in: a real browser-like client, the real Dex in the local cluster, the API on
this laptop. Skipped unless DOCKYARD_E2E=1.

Needs: the cluster with Dex (scripts\\dev-up.ps1), the demo data (python -m dockyard_api.seed)
and the API running: uvicorn dockyard_api.main:create_app --factory --app-dir src
"""

import html
import os
import re
from urllib.parse import urljoin

import httpx2
import pytest

pytestmark = pytest.mark.skipif(
    os.environ.get("DOCKYARD_E2E") != "1", reason="end-to-end test: set DOCKYARD_E2E=1"
)

API = os.environ.get("DOCKYARD_E2E_API", "http://127.0.0.1:8000")
DEMO_PASSWORD = "dockyard-demo"


def sign_in(email: str, password: str = DEMO_PASSWORD) -> tuple[httpx2.Client, httpx2.Response]:
    """Do what a browser does: follow Dockyard to Dex, fill in the login form, follow back."""
    client = httpx2.Client(follow_redirects=True, timeout=15, trust_env=False)
    login_page = client.get(f"{API}/auth/login")
    form = re.search(r'<form[^>]*action="([^"]+)"', login_page.text)
    assert form, f"no login form at {login_page.url}"
    form_url = urljoin(str(login_page.url), html.unescape(form.group(1)))
    final = client.post(form_url, data={"login": email, "password": password})
    return client, final


@pytest.mark.parametrize(
    "email, teams",
    [
        ("alice@example.com", [("payments", "developer")]),
        ("bob@example.com", [("search", "maintainer")]),
        ("carol@example.com", []),
        ("dave@example.com", [("payments", "developer"), ("search", "viewer")]),
    ],
)
def test_each_person_signs_in_and_sees_only_their_own_teams(email: str, teams: list):
    client, final = sign_in(email)
    assert final.status_code == 200, final.text[:300]
    me = client.get(f"{API}/api/me").json()
    assert me["email"] == email
    assert [(team["slug"], team["role"]) for team in me["teams"]] == teams


def test_an_uninvited_person_is_refused_by_dockyard():
    client, final = sign_in("eve@example.com")
    assert final.status_code == 403
    assert "not been invited" in final.text
    assert client.get(f"{API}/api/me").status_code == 401


def test_a_wrong_password_never_reaches_dockyard():
    client, final = sign_in("alice@example.com", password="wrong-password")
    assert str(final.url).startswith("http://localhost:8080/dex/")  # still on Dex's login page
    assert client.get(f"{API}/api/me").status_code == 401
