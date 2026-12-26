"""The numbers on the first page and the log of changes: right, complete, and only for my teams."""

from collections import Counter
from datetime import UTC, datetime, timedelta

import httpx2
import pytest
from conftest import Company
from sqlalchemy import delete, insert, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from dockyard_api import seed
from dockyard_api.models import Action, Change, Membership, Role, Team, User


def log(company: Company) -> list[tuple]:
    """Every line in the log, oldest first, in words."""
    names = {person.id: name for name, person in company.people.items()}
    for user in company.db.scalars(select(User)):
        names.setdefault(user.id, user.email)
    return [
        (
            names[line.actor_id],
            line.action.value,
            names.get(line.person_id),
            line.old_role,
            line.new_role,
        )
        for line in company.db.scalars(select(Change).order_by(Change.id))
    ]


# --- Writing the log ----------------------------------------------------------------------


def test_every_change_leaves_one_line_that_says_who_did_what(company: Company):
    company.create_team(slug="growth", maintainer="mona@example.com")
    path = "/api/teams/payments/members"
    company.call("mona", "PUT", path, json={"email": "bob@example.com", "role": "viewer"})
    company.call("mona", "PUT", path, json={"email": "bob@example.com", "role": "developer"})
    company.call("mona", "DELETE", f"{path}/{company.people['bob'].id}")
    assert log(company) == [
        ("carol", "team_created", None, None, None),
        ("carol", "member_added", "mona", None, Role.MAINTAINER),
        ("mona", "member_added", "bob", None, Role.VIEWER),
        ("mona", "role_changed", "bob", Role.VIEWER, Role.DEVELOPER),
        ("mona", "member_removed", "bob", Role.DEVELOPER, None),
    ]


def test_what_changes_nothing_or_is_refused_leaves_no_line(company: Company):
    path = "/api/teams/payments/members"
    same = {"email": "vera@example.com", "role": "viewer"}  # she already is one
    assert company.call("mona", "PUT", path, json=same).status_code == 200
    assert company.call("vera", "PUT", path, json=same).status_code == 403
    assert company.create_team(slug="payments").status_code == 409
    bob = company.people["bob"].id  # in another team
    assert company.call("mona", "DELETE", f"{path}/{bob}").status_code == 404
    assert log(company) == []


@pytest.mark.parametrize(
    "attack",
    ["UPDATE changes SET action = 'member_added'", "DELETE FROM changes", "TRUNCATE changes"],
)
def test_the_database_refuses_to_rewrite_the_log(company: Company, attack: str):
    company.create_team()
    with pytest.raises(DBAPIError, match="the log of changes can only grow"):
        company.db.execute(text(attack))


# --- Reading the log ----------------------------------------------------------------------


def add_lines(
    company: Company, team: Team, *times: datetime, action: Action = Action.MEMBER_ADDED
) -> None:
    rows = [
        {
            "at": at,
            "action": action,
            "actor_id": company.people["carol"].id,
            "team_id": team.id,
            "person_id": company.people["vera"].id,
            "new_role": Role.VIEWER,
        }
        for at in times
    ]
    company.db.execute(insert(Change), rows)


def test_the_log_shows_only_my_teams_newest_first(company: Company):
    now = datetime.now(UTC)
    add_lines(company, company.payments, now - timedelta(hours=2), now - timedelta(hours=1))
    add_lines(company, company.search, now)
    seen = {
        who: company.call(who, "GET", "/api/changes").json() for who in ("vera", "bob", "carol")
    }
    assert [line["team_slug"] for line in seen["vera"]] == ["payments", "payments"]
    assert [line["team_slug"] for line in seen["bob"]] == ["search"]
    assert [line["team_slug"] for line in seen["carol"]] == ["search", "payments", "payments"]
    newest = seen["carol"][0]
    assert (newest["actor"]["name"], newest["person"]["name"]) == ("Carol", "Vera")
    assert newest["person"]["id"] == str(company.people["vera"].id)
    assert newest["new_role"] == "viewer"


def test_the_log_can_be_narrowed_to_one_team_and_one_kind_of_change(company: Company):
    now = datetime.now(UTC)
    add_lines(company, company.payments, now, now)
    add_lines(company, company.payments, now, action=Action.MEMBER_REMOVED)
    add_lines(company, company.search, now)

    def found(who: str, query: str) -> Counter:
        lines = company.call(who, "GET", f"/api/changes?{query}").json()
        return Counter((line["team_slug"], line["action"]) for line in lines)

    added, removed = ("payments", "member_added"), ("payments", "member_removed")
    assert found("carol", "team=payments") == {added: 2, removed: 1}
    assert found("carol", "team=payments&action=member_removed") == {removed: 1}
    assert found("carol", "action=member_added") == {added: 2, ("search", "member_added"): 1}
    # Asking for a team by name does not open it: Bob is not in Payments.
    assert found("bob", "team=payments") == found("bob", "team=no-such-team") == {}
    assert company.call("bob", "GET", "/api/changes?action=drop-table").status_code == 422


@pytest.mark.parametrize("name", ["%00", "PAYMENTS", "' OR 1=1 --"])
def test_in_a_team_that_cannot_exist_nothing_happened(company: Company, name: str):
    answer = company.call("mona", "GET", f"/api/changes?team={name}")
    assert (answer.status_code, answer.json()) == (200, [])


@pytest.mark.parametrize("before", ["0", "-1", "9" * 30, "soon"])
def test_an_id_that_no_line_can_have_is_refused(company: Company, before: str):
    assert company.call("mona", "GET", f"/api/changes?before={before}").status_code == 422


def test_older_lines_come_page_by_page_without_gaps_or_repeats(company: Company):
    add_lines(company, company.payments, *[datetime.now(UTC)] * 7)
    pages, before = [], ""
    while page := company.call("vera", "GET", f"/api/changes?limit=3{before}").json():
        pages.append([line["id"] for line in page])
        before = f"&before={page[-1]['id']}"
    assert [len(page) for page in pages] == [3, 3, 1]
    ids = [number for page in pages for number in page]
    assert ids == sorted(set(ids), reverse=True)


# --- The numbers --------------------------------------------------------------------------


def test_the_numbers_count_only_teams_i_may_see(company: Company):
    db = company.db
    db.add(Membership(user=company.people["vera"], team=company.search, role=Role.VIEWER))
    db.add(
        Membership(
            user=User(email="new@example.com", display_name="New"),
            team=company.search,
            role=Role.VIEWER,
        )
    )
    db.flush()
    seen = {
        who: company.call(who, "GET", "/api/overview").json() for who in ("devin", "vera", "carol")
    }
    # Vera is in both teams and counts once. New has not signed in and is only in "search".
    assert [seen[who]["people"] for who in seen] == [3, 5, 5]
    new = [{"name": "New", "teams": ["Search"]}]
    assert [seen[who]["waiting"] for who in seen] == [[], new, new]
    assert [team["slug"] for team in seen["devin"]["teams"]] == ["payments"]
    [payments, search] = seen["carol"]["teams"]
    assert (payments["maintainers"], payments["developers"], payments["viewers"]) == (1, 1, 1)
    assert (search["maintainers"], search["developers"], search["viewers"]) == (1, 0, 2)
    assert (payments["my_role"], payments["last_change"]) == (None, None)
    assert payments["faces"] == ["Mona", "Devin", "Vera"]  # maintainers first
    assert (search["people"], search["faces"]) == (3, ["Bob", "New", "Vera"])


def test_a_team_without_a_maintainer_says_who_took_the_last_one_away(company: Company):
    mona, vera = (company.people[name].id for name in ("mona", "vera"))
    members = "/api/teams/payments/members"
    company.call("carol", "DELETE", f"{members}/{mona}")
    company.call("carol", "DELETE", f"{members}/{vera}")  # later, but she was only a viewer
    [payments, search] = company.call("carol", "GET", "/api/overview").json()["teams"]
    assert (payments["has_maintainer"], search["has_maintainer"]) == (False, True)
    line = payments["lost_maintainer"]
    assert (line["actor"]["name"], line["action"], line["person"]["name"]) == (
        "Carol",
        "member_removed",
        "Mona",
    )
    assert search["lost_maintainer"] is None
    company.db.execute(delete(Membership).where(Membership.team_id == company.search.id))
    [_, search] = company.call("carol", "GET", "/api/overview").json()["teams"]
    assert (search["has_maintainer"], search["lost_maintainer"]) == (False, None)


def test_somebody_without_a_team_gets_zeros_not_an_error(company: Company):
    company.db.add(nobody := User(email="n@example.com", display_name="N", subject="sub-n"))
    company.db.flush()
    company.people["nobody"] = nobody
    answer = company.call("nobody", "GET", "/api/overview").json()
    assert (answer["people"], answer["waiting"], answer["teams"]) == (0, [], [])
    assert [week["changes"] for week in answer["weeks"]] == [[]] * 8
    assert company.call("nobody", "GET", "/api/changes").json() == []


@pytest.mark.parametrize("offset", [-600, 0, 330, 480, 840])
def test_a_day_starts_at_midnight_where_the_reader_is(company: Company, offset: int):
    ahead = timedelta(minutes=offset)
    here = datetime.now(UTC) + ahead
    midnight = here.replace(hour=0, minute=0, second=0, microsecond=0) - ahead
    # The newest week is today and the six days before, so it began six midnights ago.
    this_week, first_week = midnight - timedelta(days=6), midnight - timedelta(days=55)
    second = timedelta(seconds=1)
    add_lines(company, company.payments, first_week - second, first_week)
    add_lines(company, company.payments, this_week - second, this_week, midnight)
    weeks = company.call("vera", "GET", f"/api/overview?utc_offset={offset}").json()["weeks"]
    today = here.date()
    assert (weeks[0]["first_day"], weeks[-1]["last_day"]) == (
        (today - timedelta(days=55)).isoformat(),
        today.isoformat(),
    )
    counts = [sum(change["count"] for change in week["changes"]) for week in weeks]
    assert counts == [1, 0, 0, 0, 0, 0, 1, 2]


def test_the_weeks_say_which_team_and_which_kind_of_change(company: Company):
    now = datetime.now(UTC)
    add_lines(company, company.payments, now, now)
    add_lines(company, company.payments, now, action=Action.ROLE_CHANGED)
    add_lines(company, company.search, now)
    changes = company.call("carol", "GET", "/api/overview").json()["weeks"][-1]["changes"]
    assert changes == [
        {"team": "payments", "action": "member_added", "count": 2},
        {"team": "payments", "action": "role_changed", "count": 1},
        {"team": "search", "action": "member_added", "count": 1},
    ]
    seen_by_bob = company.call("bob", "GET", "/api/overview").json()["weeks"][-1]["changes"]
    assert [change["team"] for change in seen_by_bob] == ["search"]


# --- Service health -----------------------------------------------------------------------


def test_service_health_reports_a_silent_sign_in_provider(
    company: Company, monkeypatch: pytest.MonkeyPatch
):
    def answer(url: str, timeout: float):
        return httpx2.Response(200, json={}, request=httpx2.Request("GET", url))

    def silence(url: str, timeout: float):
        raise httpx2.ConnectError("nobody there")

    monkeypatch.setattr(httpx2, "get", answer)
    good = company.call("vera", "GET", "/api/services").json()
    assert good["environment"] == "test"
    assert good["database_ms"] >= 0 and good["sign_in_ms"] >= 0
    monkeypatch.setattr(httpx2, "get", silence)
    assert company.call("vera", "GET", "/api/services").json()["sign_in_ms"] is None


# --- Demo data ----------------------------------------------------------------------------


def test_the_demo_story_is_told_once_and_ends_as_the_readme_says(db: Session):
    seed.seed(db)
    lines = len(seed.STORY.strip().splitlines())
    assert len(db.scalars(select(Change)).all()) == lines
    roles = {
        (m.user.display_name, m.team.name): m.role.value for m in db.scalars(select(Membership))
    }
    assert roles[("Alice", "Payments")] == "developer"
    assert roles[("Bob", "Search")] == "maintainer"
    assert (roles[("Dave", "Payments")], roles[("Dave", "Search")]) == ("developer", "viewer")
    assert ("Bob", "Payments") not in roles and ("Alice", "Search") not in roles
    assert not any(team == "Payments" and role == "maintainer" for (_, team), role in roles.items())
    assert db.scalar(select(User).where(User.email == "eve@example.com")) is None
    assert len(set(db.scalars(select(Team.color)))) == 6  # every team can be told apart

    db.delete(db.scalars(select(Membership)).first())  # somebody works with the demo ...
    db.flush()
    seed.seed(db)  # ... and starts Dockyard again
    assert len(db.scalars(select(Membership)).all()) == len(roles) - 1
    assert len(db.scalars(select(Change)).all()) == lines


def test_the_demo_story_stays_out_of_a_database_that_is_in_use(db: Session):
    """For example one from before there was a log: it has teams, but no history."""
    db.add(Team(slug="payments", name="My own team"))
    db.flush()
    seed.seed(db)
    assert db.scalars(select(Team.name)).all() == ["My own team"]
    assert db.scalars(select(User)).all() == []
