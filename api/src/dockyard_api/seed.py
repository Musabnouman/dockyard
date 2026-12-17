"""Demo data for local development: two teams and four invited people.

Run: python -m dockyard_api.seed   (safe to run again: existing rows are left alone)

The same people exist in the local Dex (gitops/workloads/dex/config.yaml), password
"dockyard-demo". Eve exists in Dex too but is NOT invited here: Dockyard must refuse her.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from dockyard_api.db import get_engine
from dockyard_api.models import Membership, Role, Team, User

TEAMS = {"payments": "Payments", "search": "Search"}

PEOPLE = [
    # email, display name, platform admin?, {team: role}
    ("alice@example.com", "Alice", False, {"payments": Role.DEVELOPER}),
    ("bob@example.com", "Bob", False, {"search": Role.MAINTAINER}),
    ("carol@example.com", "Carol", True, {}),
    ("dave@example.com", "Dave", False, {"payments": Role.DEVELOPER, "search": Role.VIEWER}),
]


def seed(db: Session) -> None:
    teams = {}
    for slug, name in TEAMS.items():
        team = db.scalar(select(Team).where(Team.slug == slug))
        if team is None:
            team = Team(slug=slug, name=name)
            db.add(team)
        teams[slug] = team
    for email, display_name, admin, roles in PEOPLE:
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(email=email, display_name=display_name, is_platform_admin=admin)
            db.add(user)
        db.flush()
        existing = {m.team.slug for m in user.memberships}
        for slug, role in roles.items():
            if slug not in existing:
                db.add(Membership(user=user, team=teams[slug], role=role))


def main() -> None:
    with Session(get_engine()) as db:
        seed(db)
        db.commit()
        for user in db.scalars(select(User).order_by(User.email)):
            teams = ", ".join(f"{m.team.slug} ({m.role.value})" for m in user.memberships)
            admin = " [platform admin]" if user.is_platform_admin else ""
            print(f"{user.email:22} {teams or '-'}{admin}")


if __name__ == "__main__":
    main()
