"""The database itself enforces the team rules, even for code that bypasses the API."""

import pytest
from sqlalchemy import delete, func, insert, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from dockyard_api.models import Membership, Role, Team, User


def add_user(db: Session, email: str = "alice@example.com") -> User:
    user = User(email=email, display_name=email.split("@")[0].title())
    db.add(user)
    db.flush()  # send the INSERT now, so database errors appear here
    return user


def add_team(db: Session, slug: str = "payments") -> Team:
    team = Team(slug=slug, name=slug.title())
    db.add(team)
    db.flush()
    return team


@pytest.mark.parametrize("slug", ["payments", "team-42", "abc"])
def test_dns_safe_slugs_are_accepted(db: Session, slug: str):
    assert add_team(db, slug).id is not None


@pytest.mark.parametrize("slug", ["Payments", "pay ments", "-payments", "payments-", "ab", "pay!"])
def test_unsafe_slugs_are_refused_by_the_database(db: Session, slug: str):
    with pytest.raises(IntegrityError):
        add_team(db, slug)


def test_emails_are_unique(db: Session):
    add_user(db, "alice@example.com")
    with pytest.raises(IntegrityError):
        add_user(db, "alice@example.com")


def test_a_user_has_at_most_one_membership_per_team(db: Session):
    user, team = add_user(db), add_team(db)
    row = {"user_id": user.id, "team_id": team.id, "role": Role.DEVELOPER}
    db.execute(insert(Membership).values(**row))
    with pytest.raises(IntegrityError):
        db.execute(insert(Membership).values(**row))


def test_deleting_a_team_deletes_its_memberships(db: Session):
    user, team = add_user(db), add_team(db)
    db.execute(insert(Membership).values(user_id=user.id, team_id=team.id, role=Role.VIEWER))
    # A plain SQL delete, not the ORM: proves the database cascades on its own.
    db.execute(delete(Team).where(Team.id == team.id))
    assert db.scalar(select(func.count()).select_from(Membership)) == 0


def test_roles_are_stored_as_readable_text(db: Session):
    db.add(Membership(user=add_user(db), team=add_team(db), role=Role.MAINTAINER))
    db.flush()
    assert db.scalar(text("SELECT role::text FROM memberships")) == "maintainer"
