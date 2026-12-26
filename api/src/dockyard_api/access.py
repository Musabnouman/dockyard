"""Who may touch which team. Every endpoint about one team passes through this file."""

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException
from sqlalchemy import Select, and_, select
from sqlalchemy.orm import Session

from dockyard_api.auth import CurrentUser
from dockyard_api.db import get_db
from dockyard_api.models import SLUG_PATTERN, Membership, Role, Team, User

DbDep = Annotated[Session, Depends(get_db)]


def teams_of(user: User) -> Select[tuple[Team, Role | None]]:
    """The teams this person is in, with their role. Platform admins see every team."""
    mine = and_(Membership.team_id == Team.id, Membership.user_id == user.id)
    return select(Team, Membership.role).join(Membership, mine, isouter=user.is_platform_admin)


@dataclass(frozen=True)
class TeamAccess:
    """Proof that this person may see this team, and what they may do in it."""

    team: Team
    user: User
    role: Role


def get_team_access(slug: str, user: CurrentUser, db: DbDep) -> TeamAccess:
    """The gate: turn the team name in the address into a TeamAccess, or answer 404.

    "You are not in this team" and "there is no such team" get exactly the same answer, so
    guessing names reveals nothing about other teams.
    """
    row = None
    if re.fullmatch(SLUG_PATTERN, slug):
        mine = and_(Membership.team_id == Team.id, Membership.user_id == user.id)
        query = select(Team, Membership.role).outerjoin(Membership, mine).where(Team.slug == slug)
        row = db.execute(query).one_or_none()
    if row is None or (row.role is None and not user.is_platform_admin):
        raise HTTPException(status_code=404, detail="team not found")
    role = Role.MAINTAINER if user.is_platform_admin else row.role
    return TeamAccess(team=row.Team, user=user, role=role)


def require(minimum: Role) -> Callable[[TeamAccess], TeamAccess]:
    """For endpoints that need more than being in the team. Members who lack the role get 403:
    they already know the team exists, so saying "not allowed" gives nothing away."""

    def check(access: Annotated[TeamAccess, Depends(get_team_access)]) -> TeamAccess:
        if not access.role.at_least(minimum):
            raise HTTPException(status_code=403, detail=f"this needs the {minimum} role")
        return access

    return check


def get_platform_admin(user: CurrentUser) -> User:
    if not user.is_platform_admin:
        raise HTTPException(status_code=403, detail="this needs a platform admin")
    return user


AsMember = Annotated[TeamAccess, Depends(get_team_access)]
AsMaintainer = Annotated[TeamAccess, Depends(require(Role.MAINTAINER))]
PlatformAdmin = Annotated[User, Depends(get_platform_admin)]
