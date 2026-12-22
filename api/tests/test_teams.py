"""Teams: who may see and change what, and everything an outsider might try."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from dockyard_api import auth
from dockyard_api.models import Membership, Role, Team, User

PUBLIC = {"/healthz", "/readyz", "/api/version", "/auth/login", "/auth/callback", "/auth/logout"}


class Company:
    """Two teams. Bob runs "search"; everyone else is in "payments", except Carol the admin."""

    def __init__(self, db: Session, client: TestClient) -> None:
        self.db, self.client = db, client
        self.payments = Team(slug="payments", name="Payments")
        self.search = Team(slug="search", name="Search")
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

    def role_of(self, who: str, team: Team) -> Role | None:
        pair = (Membership.user_id == self.people[who].id, Membership.team_id == team.id)
        return self.db.scalar(select(Membership.role).where(*pair))


@pytest.fixture
def company(db: Session, client: TestClient) -> Company:
    return Company(db, client)


# --- The permission table -----------------------------------------------------------------
# bob is an outsider here: a maintainer, but of another team.

WHO = [None, "bob", "vera", "devin", "mona", "carol"]
#                              nobody outsider viewer developer maintainer admin
TABLE = {
    "see the team":            [401,  404,     200,   200,      200,       200],
    "add or change a member":  [401,  404,     403,   403,      200,       200],
    "remove a member":         [401,  404,     403,   403,      204,       204],
    "create a team":           [401,  403,     403,   403,      403,       201],
}  # fmt: skip


def attempt(company: Company, action: str, who: str | None):
    vera = company.people["vera"].id
    requests = {
        "see the team": ("GET", "/api/teams/payments", None),
        "add or change a member": (
            "PUT",
            "/api/teams/payments/members",
            {"email": "new@example.com", "role": "viewer"},
        ),
        "remove a member": ("DELETE", f"/api/teams/payments/members/{vera}", None),
        "create a team": ("POST", "/api/teams", {"slug": "growth", "name": "Growth"}),
    }
    method, path, body = requests[action]
    return company.call(who, method, path, json=body)


@pytest.mark.parametrize(
    "action, who, expected",
    [(action, who, code) for action, row in TABLE.items() for who, code in zip(WHO, row)],
)
def test_permission_table(company: Company, action: str, who: str | None, expected: int):
    assert attempt(company, action, who).status_code == expected


# --- Nobody can forget the gate -----------------------------------------------------------


def operations(client: TestClient) -> list[tuple[str, str]]:
    paths = client.app.openapi()["paths"]
    return [(method.upper(), path) for path, item in paths.items() for method in item]


def test_every_team_endpoint_answers_an_outsider_as_if_the_team_did_not_exist(company: Company):
    """Finds the team endpoints by itself, so one added next year is checked without a new test."""
    team_operations = [o for o in operations(company.client) if o[1].startswith("/api/teams/{")]
    assert len(team_operations) >= 3, "found too few team endpoints: is this test still looking?"
    body = {"email": "x@example.com", "role": "viewer"}
    for method, path in team_operations:
        path = path.replace("{user_id}", str(company.people["mona"].id))
        json = None if method in ("GET", "DELETE") else body
        real = company.call("bob", method, path.replace("{slug}", "payments"), json=json)
        invented = company.call("bob", method, path.replace("{slug}", "no-such-team"), json=json)
        assert real.status_code == 404, f"{method} {path} let an outsider in"
        assert (real.status_code, real.json()) == (invented.status_code, invented.json())
    assert company.role_of("mona", company.payments) == Role.MAINTAINER


def test_everything_needs_a_sign_in_unless_listed_as_public(company: Company):
    private = [o for o in operations(company.client) if o[1] not in PUBLIC]
    assert len(private) >= 6
    for method, path in private:
        path = path.replace("{slug}", "payments").replace("{user_id}", str(uuid.uuid4()))
        assert company.call(None, method, path, json={}).status_code == 401, f"{method} {path}"


# --- What people see ----------------------------------------------------------------------


def test_the_list_shows_only_my_own_teams(company: Company):
    assert company.call("vera", "GET", "/api/teams").json() == [
        {"slug": "payments", "name": "Payments", "my_role": "viewer"}
    ]


def test_an_admin_sees_every_team(company: Company):
    seen = company.call("carol", "GET", "/api/teams").json()
    assert [(t["slug"], t["my_role"]) for t in seen] == [("payments", None), ("search", None)]


def test_a_team_page_lists_only_its_own_members(company: Company):
    page = company.call("vera", "GET", "/api/teams/payments").json()
    members = [(m["email"], m["role"]) for m in page["members"]]
    assert members == [
        ("devin@example.com", "developer"),
        ("mona@example.com", "maintainer"),
        ("vera@example.com", "viewer"),
    ]


@pytest.mark.parametrize("slug", ["PAYMENTS", "payments ", "%00", "' OR 1=1 --", "x" * 300])
def test_odd_team_names_are_simply_not_found(company: Company, slug: str):
    assert company.call("vera", "GET", f"/api/teams/{slug}").status_code == 404


# --- Managing members ---------------------------------------------------------------------


def test_adding_someone_new_invites_them_once(company: Company):
    path, person = "/api/teams/payments/members", {"email": " Nina@Example.com ", "role": "viewer"}
    first = company.call("mona", "PUT", path, json=person).json()
    assert (first["email"], first["role"], first["has_signed_in"]) == (
        "nina@example.com",
        "viewer",
        False,
    )
    again = company.call(
        "mona", "PUT", path, json={"email": "NINA@example.com", "role": "developer"}
    )
    assert again.json()["user_id"] == first["user_id"]
    assert again.json()["role"] == "developer"
    count = select(func.count()).select_from(User).where(User.email == "nina@example.com")
    assert company.db.scalar(count) == 1


def test_changing_a_role_in_my_team_leaves_other_teams_alone(company: Company):
    body = {"email": "bob@example.com", "role": "viewer"}
    assert company.call("mona", "PUT", "/api/teams/payments/members", json=body).status_code == 200
    assert company.role_of("bob", company.payments) == Role.VIEWER
    assert company.role_of("bob", company.search) == Role.MAINTAINER


def test_a_maintainer_cannot_remove_someone_from_another_team(company: Company):
    """Mona may remove people, but only from her own team, whatever id she sends."""
    bob = company.people["bob"].id
    assert company.call("mona", "DELETE", f"/api/teams/payments/members/{bob}").status_code == 404
    assert company.role_of("bob", company.search) == Role.MAINTAINER


@pytest.mark.parametrize("extra", [{"is_platform_admin": True}, {"subject": "sub-of-attacker"}])
def test_an_invitation_cannot_smuggle_in_extra_powers(company: Company, extra: dict):
    body = {"email": "nina@example.com", "role": "viewer", **extra}
    company.call("mona", "PUT", "/api/teams/payments/members", json=body)
    nina = company.db.scalars(select(User).where(User.email == "nina@example.com")).one()
    assert (nina.is_platform_admin, nina.subject) == (False, None)


@pytest.mark.parametrize(
    "body",
    [
        {"email": "mi\u212ae@example.com", "role": "viewer"},  # the Kelvin sign, not a K
        {"email": "not-an-address", "role": "viewer"},
        {"email": "a@example.com", "role": "owner"},
        {"email": "a@example.com"},
    ],
    ids=["lookalike-letter", "no-at-sign", "unknown-role", "no-role"],
)
def test_a_malformed_invitation_is_refused(company: Company, body: dict):
    response = company.call("mona", "PUT", "/api/teams/payments/members", json=body)
    assert response.status_code == 422


def test_a_team_name_can_be_taken_only_once(company: Company):
    body = {"slug": "payments", "name": "Another Payments"}
    assert company.call("carol", "POST", "/api/teams", json=body).status_code == 409


@pytest.mark.parametrize("slug", ["Payments", "a", "-pay", "pay_ments", "pay\n"])
def test_a_team_name_kubernetes_cannot_use_is_refused(company: Company, slug: str):
    response = company.call("carol", "POST", "/api/teams", json={"slug": slug, "name": "X"})
    assert response.status_code == 422


# --- Requests sent by other websites ------------------------------------------------------

OWN = "http://127.0.0.1:8000"  # Settings.public_url


@pytest.mark.parametrize(
    "headers, allowed",
    [
        ({"Origin": OWN}, True),
        ({"Origin": OWN, "Sec-Fetch-Site": "same-origin"}, True),
        ({}, True),  # not a browser: a script brings its own credentials
        ({"Origin": "http://hello.localhost:8080"}, False),  # an app Dockyard hosts
        ({"Origin": "http://127.0.0.1:9999"}, False),
        ({"Origin": "https://127.0.0.1:8000"}, False),
        ({"Origin": "null"}, False),
        ({"Sec-Fetch-Site": "same-site"}, False),  # a sibling app on the same company domain
        ({"Sec-Fetch-Site": "cross-site"}, False),
    ],
)
def test_changes_are_accepted_only_from_dockyards_own_pages(
    company: Company, headers: dict, allowed: bool
):
    body = {"email": "vera@example.com", "role": "maintainer"}
    path = "/api/teams/payments/members"
    response = company.call("mona", "PUT", path, json=body, headers=headers)
    assert response.status_code == (200 if allowed else 403)
    expected = Role.MAINTAINER if allowed else Role.VIEWER
    assert company.role_of("vera", company.payments) == expected


def test_reading_is_not_blocked_by_the_origin_check(company: Company):
    headers = {"Origin": "http://hello.localhost:8080"}
    assert company.call("vera", "GET", "/api/teams", headers=headers).status_code == 200


# --- Comparing roles ----------------------------------------------------------------------


def test_roles_are_ranked_by_power_not_by_alphabet():
    order = [Role.VIEWER, Role.DEVELOPER, Role.MAINTAINER]
    for i, role in enumerate(order):
        assert [role.at_least(minimum) for minimum in order] == [i >= 0, i >= 1, i >= 2]
    with pytest.raises(TypeError):
        _ = Role.VIEWER >= Role.MAINTAINER
