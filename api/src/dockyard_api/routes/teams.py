"""Teams and their members."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy import and_, delete, select
from sqlalchemy.dialects.postgresql import insert

from dockyard_api.access import (
    AsMaintainer,
    AsMember,
    DbDep,
    PlatformAdmin,
    get_team_access,
)
from dockyard_api.auth import CurrentUser
from dockyard_api.models import SLUG_PATTERN, Membership, Role, Team, User

router = APIRouter(prefix="/api/teams", tags=["teams"])

# Everything about ONE team hangs off this router. The gate is attached to the router itself,
# so a new endpoint added here is protected even if its author forgets about permissions.
team_router = APIRouter(
    prefix="/api/teams/{slug}", tags=["teams"], dependencies=[Depends(get_team_access)]
)

Slug = Annotated[str, StringConstraints(pattern=SLUG_PATTERN)]
TeamName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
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


class TeamIn(BaseModel):
    slug: Slug
    name: TeamName


class TeamOut(BaseModel):
    slug: str
    name: str
    my_role: Role | None  # None: a platform admin looking at a team they are not in


class MemberIn(BaseModel):
    email: Email
    role: Role


class MemberOut(BaseModel):
    user_id: uuid.UUID
    email: str
    display_name: str
    role: Role
    has_signed_in: bool


class TeamDetailOut(TeamOut):
    members: list[MemberOut]


def _member_out(user: User, role: Role) -> MemberOut:
    return MemberOut(
        user_id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=role,
        has_signed_in=user.subject is not None,
    )


@router.get("")
def list_teams(user: CurrentUser, db: DbDep) -> list[TeamOut]:
    """The teams I am in. Platform admins see every team."""
    mine = and_(Membership.team_id == Team.id, Membership.user_id == user.id)
    query = select(Team, Membership.role).join(Membership, mine, isouter=user.is_platform_admin)
    return [
        TeamOut(slug=team.slug, name=team.name, my_role=role)
        for team, role in db.execute(query.order_by(Team.slug))
    ]


@router.post("", status_code=201)
def create_team(body: TeamIn, admin: PlatformAdmin, db: DbDep) -> TeamOut:
    # "Insert unless it exists" is one database step, so two admins cannot both succeed.
    new_id = db.scalar(
        insert(Team)
        .values(slug=body.slug, name=body.name)
        .on_conflict_do_nothing(index_elements=[Team.slug])
        .returning(Team.id)
    )
    if new_id is None:
        raise HTTPException(status_code=409, detail="a team with this slug already exists")
    db.commit()
    return TeamOut(slug=body.slug, name=body.name, my_role=None)


@team_router.get("")
def get_team(access: AsMember, db: DbDep) -> TeamDetailOut:
    members = db.execute(
        select(User, Membership.role)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.team_id == access.team.id)
        .order_by(User.email)
    ).all()
    mine = next((role for user, role in members if user.id == access.user.id), None)
    return TeamDetailOut(
        slug=access.team.slug,
        name=access.team.name,
        my_role=mine,
        members=[_member_out(user, role) for user, role in members],
    )


@team_router.put("/members")
def set_member(body: MemberIn, access: AsMaintainer, db: DbDep) -> MemberOut:
    """Make sure this person is in the team with this role; run it twice, same result.

    Someone new to Dockyard is invited by this. That is safe for a maintainer to do: an
    invitation only helps people who can already sign in at the company's identity provider.
    """
    db.execute(
        insert(User)
        .values(email=body.email, display_name=body.email.split("@")[0][:200])
        .on_conflict_do_nothing(index_elements=[User.email])
    )
    person = db.scalars(select(User).where(User.email == body.email)).one()
    db.execute(
        insert(Membership)
        .values(user_id=person.id, team_id=access.team.id, role=body.role)
        .on_conflict_do_update(
            index_elements=[Membership.user_id, Membership.team_id], set_={"role": body.role}
        )
    )
    db.commit()
    return _member_out(person, body.role)


@team_router.delete("/members/{user_id}", status_code=204)
def remove_member(user_id: uuid.UUID, access: AsMaintainer, db: DbDep) -> Response:
    # Always filter by THIS team as well: the person's id alone could name a member of another.
    removed = db.execute(
        delete(Membership)
        .where(Membership.team_id == access.team.id, Membership.user_id == user_id)
        .returning(Membership.user_id)
    ).one_or_none()
    if removed is None:
        raise HTTPException(status_code=404, detail="no such member in this team")
    db.commit()
    return Response(status_code=204)
