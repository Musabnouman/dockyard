"""Demo data for local development: a small company, and what happened in its first two months.

Run: python -m dockyard_api.seed   (safe to run again: it only fills a database without any teams)

Alice, Bob, Carol and Dave also exist in the local Dex (gitops/workloads/dex/dex.yaml), password
"dockyard-demo". Eve exists in Dex too but is NOT invited here: Dockyard must refuse her. The
others are only names, so that the pages have something to show.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from dockyard_api.db import get_engine
from dockyard_api.models import Action, Change, Membership, Role, Team, User

CAN_SIGN_IN = {"alice", "bob", "carol", "dave"}
NEVER_CAME = {"sam", "lena"}  # invited, but they have not signed in yet
COLORS = {"payments": 5, "search": 2, "platform": 6, "checkout": 7, "mobile": 4, "data": 1}

# Every line starts with how many days ago it happened.
STORY = """
58 carol creates payments
58 carol adds priya to payments as maintainer
57 priya adds alice to payments as viewer
55 carol creates search
55 carol adds bob to search as maintainer
54 bob adds dave to search as viewer
52 priya adds dave to payments as viewer
50 priya makes alice developer in payments
47 bob adds nina to search as viewer
45 carol creates platform
45 carol adds omar to platform as maintainer
44 omar adds bob to platform as developer
44 omar adds wei to platform as viewer
41 bob makes nina developer in search
38 omar makes wei developer in platform
34 priya makes dave developer in payments
33 omar adds nina to platform as viewer
29 carol creates checkout
29 carol adds priya to checkout as maintainer
28 priya adds tomas to checkout as viewer
28 priya adds omar to checkout as developer
28 priya adds bob to checkout as viewer
26 omar removes nina from platform
24 priya makes tomas developer in checkout
23 carol creates mobile
23 carol adds yuki to mobile as maintainer
22 yuki adds lena to mobile as viewer
22 yuki adds sam to mobile as viewer
21 yuki makes sam developer in mobile
19 bob adds wei to search as viewer
17 bob makes wei developer in search
16 yuki adds alice to mobile as viewer
14 yuki makes lena maintainer in mobile
13 omar adds tomas to platform as viewer
12 carol creates data
12 carol adds wei to data as maintainer
11 wei adds nina to data as viewer
11 wei adds lena to data as viewer
9 wei makes nina developer in data
7 omar removes tomas from platform
6 priya adds sam to checkout as viewer
5 carol removes priya from payments
4 bob adds omar to search as viewer
3 yuki adds dave to mobile as viewer
2 priya removes sam from checkout
1 wei adds yuki to data as viewer
1 bob makes omar developer in search
"""


def seed(db: Session) -> None:
    if db.scalar(select(Team.id).limit(1)) is not None:
        return  # somebody's teams, or our own story from an earlier start
    lines = STORY.strip().splitlines()
    now = datetime.now(UTC)
    for position, line in enumerate(lines):
        # A few minutes apart, so that the lines of one day keep their order.
        at = now - timedelta(days=int(line.split()[0]), minutes=7 * (len(lines) - position))
        _play(db, line, at)
        db.flush()


def _play(db: Session, line: str, at: datetime) -> None:
    """Do what one line of the story says, and write it into the log with the date it names."""
    match line.split():
        case [_, actor, "creates", slug]:
            team = Team(slug=slug, name=slug.title(), color=COLORS[slug], created_at=at)
            db.add(team)
            db.flush()
            db.add(_log(db, at, Action.TEAM_CREATED, actor, team))
        case [_, actor, "adds", name, "to", slug, "as", role]:
            team, person = _team(db, slug), _person(db, name)
            db.add(Membership(user_id=person.id, team_id=team.id, role=Role(role), created_at=at))
            db.add(_log(db, at, Action.MEMBER_ADDED, actor, team, person, new=Role(role)))
        case [_, actor, "makes", name, role, "in", slug]:
            team, person = _team(db, slug), _person(db, name)
            membership = db.get_one(Membership, (person.id, team.id))
            before, membership.role = membership.role, Role(role)
            db.add(_log(db, at, Action.ROLE_CHANGED, actor, team, person, before, Role(role)))
        case [_, actor, "removes", name, "from", slug]:
            team, person = _team(db, slug), _person(db, name)
            membership = db.get_one(Membership, (person.id, team.id))
            db.delete(membership)
            db.add(_log(db, at, Action.MEMBER_REMOVED, actor, team, person, membership.role))
        case _:
            raise ValueError(f"cannot understand this line of the story: {line!r}")


def _team(db: Session, slug: str) -> Team:
    return db.scalars(select(Team).where(Team.slug == slug)).one()


def _person(db: Session, name: str) -> User:
    email = f"{name}@example.com"
    person = db.scalar(select(User).where(User.email == email))
    if person is None:
        person = User(
            email=email,
            display_name=name.title(),
            is_platform_admin=name == "carol",
            # Whoever really signs in is linked to their account by their first sign-in.
            subject=None if name in CAN_SIGN_IN | NEVER_CAME else f"demo-{name}",
        )
        db.add(person)
        db.flush()
    return person


def _log(
    db: Session,
    at: datetime,
    action: Action,
    actor: str,
    team: Team,
    person: User | None = None,
    old: Role | None = None,
    new: Role | None = None,
) -> Change:
    return Change(
        at=at,
        action=action,
        actor_id=_person(db, actor).id,
        team_id=team.id,
        person_id=person.id if person else None,
        old_role=old,
        new_role=new,
    )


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
