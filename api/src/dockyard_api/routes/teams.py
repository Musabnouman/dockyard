"""Teams and their members."""

import uuid
from collections import Counter
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import delete, exists, literal_column, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, aliased

from dockyard_api.access import (
    AsMaintainer,
    AsMember,
    DbDep,
    PlatformAdmin,
    get_team_access,
    teams_of,
)
from dockyard_api.auth import CurrentUser
from dockyard_api.models import (
    PAINTS,
    SLUG_PATTERN,
    Action,
    Change,
    Membership,
    Role,
    Team,
    User,
)

router = APIRouter(prefix="/api/teams", tags=["teams"])

# Everything about ONE team hangs off this router. The gate is attached to the router itself,
# so a new endpoint added here is protected even if its author forgets about permissions.
team_router = APIRouter(
    prefix="/api/teams/{slug}", tags=["teams"], dependencies=[Depends(get_team_access)]
)

Slug = Annotated[str, StringConstraints(pattern=SLUG_PATTERN)]
# Every alphabet is welcome, control characters are not: PostgreSQL refuses the zero byte, and
# invisible marks that turn the text around could make one team look like another.
TeamName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=100,
        pattern=r"^[^\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]*$",
    ),
]
# Plain ASCII, exactly one "@", stored in lowercase (the database enforces the same rule).
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        max_length=320,
        pattern=r"^[!-?A-~]+@[!-?A-~]+\.[!-?A-~]+$",
    ),
]


Paint = Annotated[int, Field(ge=0, lt=PAINTS)]


class TeamIn(BaseModel):
    slug: Slug
    name: TeamName
    maintainer: Email  # a team starts with somebody who can look after it
    color: Paint | None = None  # None: the one that the fewest teams have


class TeamOut(BaseModel):
    slug: str
    name: str
    color: int
    my_role: Role | None  # None: a platform admin looking at a team they are not in
    has_maintainer: bool
    created_at: datetime


class PersonOut(BaseModel):
    id: uuid.UUID
    name: str


class MemberIn(BaseModel):
    email: Email
    role: Role


class MemberOut(BaseModel):
    user_id: uuid.UUID
    email: str
    display_name: str
    role: Role
    has_signed_in: bool
    since: datetime


class TeamDetailOut(TeamOut):
    created_by: PersonOut | None  # None: the team is older than the log of changes
    members: list[MemberOut]


def _member_out(user: User, role: Role, since: datetime) -> MemberOut:
    return MemberOut(
        user_id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=role,
        has_signed_in=user.subject is not None,
        since=since,
    )


@router.get("")
def list_teams(user: CurrentUser, db: DbDep) -> list[TeamOut]:
    """The teams I am in. Platform admins see every team."""
    anyone = aliased(Membership)
    has_maintainer = exists().where(anyone.team_id == Team.id, anyone.role == Role.MAINTAINER)
    return [
        TeamOut(
            slug=team.slug,
            name=team.name,
            color=team.color,
            my_role=role,
            has_maintainer=maintained,
            created_at=team.created_at,
        )
        for team, role, maintained in db.execute(
            teams_of(user).add_columns(has_maintainer).order_by(Team.slug)
        )
    ]


@router.post("", status_code=201)
def create_team(body: TeamIn, admin: PlatformAdmin, db: DbDep) -> TeamOut:
    color = body.color
    if color is None:
        used = Counter(db.scalars(select(Team.color)))
        color = min(range(PAINTS), key=lambda paint: used[paint])
    # "Insert unless it exists" is one database step, so two admins cannot both succeed.
    created = db.execute(
        insert(Team)
        .values(slug=body.slug, name=body.name, color=color)
        .on_conflict_do_nothing(index_elements=[Team.slug])
        .returning(Team.id, Team.created_at)
    ).one_or_none()
    if created is None:
        raise HTTPException(status_code=409, detail="a team with this slug already exists")
    new_id, created_at = created
    db.add(Change(action=Action.TEAM_CREATED, actor_id=admin.id, team_id=new_id))
    db.flush()  # the log says first that the team was created, then who came in
    maintainer, _ = _put_in_team(db, new_id, body.maintainer, Role.MAINTAINER, admin)
    my_role = Role.MAINTAINER if maintainer.id == admin.id else None
    db.commit()
    return TeamOut(
        slug=body.slug,
        name=body.name,
        color=color,
        my_role=my_role,
        has_maintainer=True,
        created_at=created_at,
    )


@team_router.get("")
def get_team(access: AsMember, db: DbDep) -> TeamDetailOut:
    members = db.execute(
        select(User, Membership.role, Membership.created_at)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.team_id == access.team.id)
        .order_by(User.display_name, User.email)
    ).all()
    mine = next((role for user, role, _ in members if user.id == access.user.id), None)
    creator = db.scalar(
        select(User)
        .join(Change, Change.actor_id == User.id)
        .where(Change.team_id == access.team.id, Change.action == Action.TEAM_CREATED)
    )
    return TeamDetailOut(
        slug=access.team.slug,
        name=access.team.name,
        color=access.team.color,
        my_role=mine,
        has_maintainer=any(role == Role.MAINTAINER for _, role, _ in members),
        created_at=access.team.created_at,
        created_by=PersonOut(id=creator.id, name=creator.display_name) if creator else None,
        members=[_member_out(user, role, since) for user, role, since in members],
    )


@team_router.put("/members")
def set_member(body: MemberIn, access: AsMaintainer, db: DbDep) -> MemberOut:
    """Make sure this person is in the team with this role; run it twice, same result."""
    person, since = _put_in_team(db, access.team.id, body.email, body.role, access.user)
    db.commit()
    return _member_out(person, body.role, since)


def _put_in_team(
    db: Session, team_id: uuid.UUID, email: str, role: Role, actor: User
) -> tuple[User, datetime]:
    """Add somebody or change their role, and log it if that changes anything.

    Someone new to Dockyard is invited by this. That is safe for a maintainer to do: an
    invitation only helps people who can already sign in at the company's identity provider.
    """
    db.execute(
        insert(User)
        .values(email=email, display_name=email.split("@")[0][:200])
        .on_conflict_do_nothing(index_elements=[User.email])
    )
    person = db.scalars(select(User).where(User.email == email)).one()
    # PostgreSQL 18 also returns the role from before, in the same step. Asking for it first would
    # let another maintainer change it in between, and the log would then tell a wrong story.
    before, since = db.execute(
        insert(Membership)
        .values(user_id=person.id, team_id=team_id, role=role)
        .on_conflict_do_update(
            index_elements=[Membership.user_id, Membership.team_id], set_={"role": role}
        )
        .returning(literal_column("old.role"), Membership.created_at)
    ).one()
    if before != role:
        db.add(
            Change(
                action=Action.ROLE_CHANGED if before else Action.MEMBER_ADDED,
                actor_id=actor.id,
                team_id=team_id,
                person_id=person.id,
                old_role=before,
                new_role=role,
            )
        )
    return person, since


@team_router.delete("/members/{user_id}", status_code=204)
def remove_member(user_id: uuid.UUID, access: AsMaintainer, db: DbDep) -> Response:
    # Always filter by THIS team as well: the person's id alone could name a member of another.
    removed = db.execute(
        delete(Membership)
        .where(Membership.team_id == access.team.id, Membership.user_id == user_id)
        .returning(Membership.role)
    ).one_or_none()
    if removed is None:
        raise HTTPException(status_code=404, detail="no such member in this team")
    db.add(
        Change(
            action=Action.MEMBER_REMOVED,
            actor_id=access.user.id,
            team_id=access.team.id,
            person_id=user_id,
            old_role=removed.role,
        )
    )
    db.commit()
    return Response(status_code=204)
