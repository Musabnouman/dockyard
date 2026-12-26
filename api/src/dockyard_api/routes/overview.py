"""The numbers on the first page, and the log of changes."""

import re
import uuid
from collections import Counter, defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import Date, Select, cast, func, select
from sqlalchemy.orm import Session, aliased

from dockyard_api.access import DbDep, teams_of
from dockyard_api.auth import CurrentUser
from dockyard_api.models import SLUG_PATTERN, Action, Change, Membership, Role, Team, User
from dockyard_api.routes.teams import PersonOut, TeamOut

router = APIRouter(prefix="/api", tags=["overview"])

WEEKS = 8  # the page compares the last four weeks with the four before
FACES = 4  # so many people of a team are shown by name
LARGEST_ID = 2**63 - 1  # PostgreSQL cannot compare an id with a larger number


class ChangeOut(BaseModel):
    id: int
    at: datetime
    action: Action
    actor: PersonOut
    team_slug: str
    team_name: str
    person: PersonOut | None
    old_role: Role | None
    new_role: Role | None


class TeamSummaryOut(TeamOut):
    people: int
    faces: list[str]  # the first few people, maintainers first
    maintainers: int
    developers: int
    viewers: int
    last_change: datetime | None
    lost_maintainer: ChangeOut | None  # what took the last one away, if the team has none


class CountOut(BaseModel):
    team: str
    action: Action
    count: int


class WeekOut(BaseModel):
    first_day: date
    last_day: date
    changes: list[CountOut]  # only what happened: there are no zeros


class WaitingOut(BaseModel):
    """Somebody who was added to teams but has never signed in."""

    name: str
    teams: list[str]


class OverviewOut(BaseModel):
    people: int
    waiting: list[WaitingOut]
    teams: list[TeamSummaryOut]
    weeks: list[WeekOut]  # the oldest first; the newest one ends today


@router.get("/overview")
def overview(
    user: CurrentUser,
    db: DbDep,
    # Minutes ahead of UTC. A day starts at midnight where the reader is, not in London.
    utc_offset: Annotated[int, Query(ge=-14 * 60, le=14 * 60)] = 0,
) -> OverviewOut:
    """Everything here is counted over the teams this person may see, and over no others."""
    teams = db.execute(teams_of(user).order_by(Team.slug)).all()
    names = {team.id: team.name for team, _ in teams}
    slugs = {team.id: team.slug for team, _ in teams}

    people: dict[uuid.UUID, User] = {}  # a person in three teams is still one person
    teams_by_person: dict[uuid.UUID, list[str]] = defaultdict(list)
    faces: dict[uuid.UUID, list[str]] = defaultdict(list)
    size: Counter[tuple[uuid.UUID, Role]] = Counter()
    members = (
        select(Membership.team_id, Membership.role, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.team_id.in_(slugs))
        .order_by(Membership.role.desc(), User.display_name, User.email)
    )
    for team_id, role, person in db.execute(members):
        people[person.id] = person
        teams_by_person[person.id].append(names[team_id])
        faces[team_id].append(person.display_name)
        size[team_id, role] += 1

    latest = select(Change.team_id, func.max(Change.at)).group_by(Change.team_id)
    last_change = {team: at for team, at in db.execute(latest.where(Change.team_id.in_(slugs)))}
    lost_maintainer = _how_they_lost_their_maintainer(
        db, [team_id for team_id in slugs if not size[team_id, Role.MAINTAINER]]
    )
    return OverviewOut(
        people=len(people),
        waiting=[
            WaitingOut(name=person.display_name, teams=sorted(teams_by_person[person.id]))
            for person in sorted(people.values(), key=lambda person: person.display_name)
            if person.subject is None
        ],
        teams=[
            TeamSummaryOut(
                slug=team.slug,
                name=team.name,
                color=team.color,
                my_role=role,
                has_maintainer=size[team.id, Role.MAINTAINER] > 0,
                created_at=team.created_at,
                people=len(faces[team.id]),
                faces=faces[team.id][:FACES],
                maintainers=size[team.id, Role.MAINTAINER],
                developers=size[team.id, Role.DEVELOPER],
                viewers=size[team.id, Role.VIEWER],
                last_change=last_change.get(team.id),
                lost_maintainer=lost_maintainer.get(team.slug),
            )
            for team, role in teams
        ],
        weeks=_changes_per_week(db, slugs, timedelta(minutes=utc_offset)),
    )


def _how_they_lost_their_maintainer(db: Session, team_ids: list[uuid.UUID]) -> dict[str, ChangeOut]:
    """For every team, the newest line that says a maintainer left or got another role."""
    newest = (
        select(func.max(Change.id))
        .where(Change.team_id.in_(team_ids), Change.old_role == Role.MAINTAINER)
        .group_by(Change.team_id)
    )
    lines = _read_log(db, select(Change).where(Change.id.in_(newest)))
    return {line.team_slug: line for line in lines}


def _changes_per_week(db: Session, slugs: dict[uuid.UUID, str], ahead: timedelta) -> list[WeekOut]:
    today = (datetime.now(UTC) + ahead).date()
    first = today - timedelta(days=7 * WEEKS - 1)
    day = cast(func.timezone("UTC", Change.at) + ahead, Date)
    counts = (
        select(day, Change.team_id, Change.action, func.count())
        .where(Change.team_id.in_(slugs), day.between(first, today))
        .group_by(day, Change.team_id, Change.action)
    )
    weeks: list[Counter[tuple[str, Action]]] = [Counter() for _ in range(WEEKS)]
    for when, team_id, action, count in db.execute(counts):
        weeks[(when - first).days // 7][slugs[team_id], action] += count
    return [
        WeekOut(
            first_day=first + timedelta(days=7 * number),
            last_day=first + timedelta(days=7 * number + 6),
            changes=[
                CountOut(team=team, action=action, count=count)
                for (team, action), count in sorted(week.items())
            ],
        )
        for number, week in enumerate(weeks)
    ]


@router.get("/changes")
def changes(
    user: CurrentUser,
    db: DbDep,
    team: Annotated[str | None, Query(description="only changes in this team")] = None,
    action: Annotated[Action | None, Query(description="only this kind of change")] = None,
    before: Annotated[
        int | None, Query(ge=1, le=LARGEST_ID, description="only lines older than this id")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[ChangeOut]:
    """What happened in the teams I may see, newest first.

    A team I may not see and a team that does not exist look the same: nothing happened there.
    """
    mine = teams_of(user).with_only_columns(Team.id)
    if team is not None:
        if not re.fullmatch(SLUG_PATTERN, team):
            return []
        mine = mine.where(Team.slug == team)
    wanted = select(Change).where(Change.team_id.in_(mine))
    if action is not None:
        wanted = wanted.where(Change.action == action)
    if before is not None:
        wanted = wanted.where(Change.id < before)
    return _read_log(db, wanted.order_by(Change.id.desc()).limit(limit))


def _read_log(db: Session, wanted: Select[tuple[Change]]) -> list[ChangeOut]:
    change, actor, person = aliased(Change, wanted.subquery()), aliased(User), aliased(User)
    lines = (
        select(change, Team, actor, person)
        .join(Team, Team.id == change.team_id)
        .join(actor, actor.id == change.actor_id)
        .outerjoin(person, person.id == change.person_id)
        .order_by(change.id.desc())
    )
    return [
        ChangeOut(
            id=line.id,
            at=line.at,
            action=line.action,
            actor=PersonOut(id=who.id, name=who.display_name),
            team_slug=team.slug,
            team_name=team.name,
            person=PersonOut(id=whom.id, name=whom.display_name) if whom else None,
            old_role=line.old_role,
            new_role=line.new_role,
        )
        for line, team, who, whom in db.execute(lines)
    ]
