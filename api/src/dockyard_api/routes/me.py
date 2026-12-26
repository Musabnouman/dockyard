"""Who am I, and which teams am I in?"""

import uuid

from fastapi import APIRouter
from pydantic import BaseModel

from dockyard_api.auth import CurrentUser
from dockyard_api.models import Role

router = APIRouter(tags=["me"])


class TeamMembershipOut(BaseModel):
    slug: str
    name: str
    role: Role


class MeOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    is_platform_admin: bool
    teams: list[TeamMembershipOut]


@router.get("/api/me")
def me(user: CurrentUser) -> MeOut:
    teams = sorted(user.memberships, key=lambda m: m.team.slug)
    return MeOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        is_platform_admin=user.is_platform_admin,
        teams=[TeamMembershipOut(slug=m.team.slug, name=m.team.name, role=m.role) for m in teams],
    )
