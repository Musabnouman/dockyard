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


@pytest.mark.parametrize(
    "email", ["Alice@example.com", "mi\u212ae@example.com", "z\u00fc@example.com"]
)
def test_the_database_accepts_one_spelling_per_email(db: Session, email: str):
    with pytest.raises(IntegrityError):
        add_user(db, email)


def test_a_user_can_belong_to_several_teams_with_different_roles(db: Session):
    dave = add_user(db, "dave@example.com")
    payments, search = add_team(db, "payments"), add_team(db, "search")
    db.add_all(
        [
            Membership(user=dave, team=payments, role=Role.DEVELOPER),
            Membership(user=dave, team=search, role=Role.VIEWER),
        ]
    )
    db.flush()
    roles = {m.team.slug: m.role for m in dave.memberships}
    assert roles == {"payments": Role.DEVELOPER, "search": Role.VIEWER}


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


def test_deleting_a_membership_keeps_the_team_and_the_user(db: Session):
    """Deletion flows from parent to child only: a membership points at a team and a user,
    so removing the membership must leave both of them in place."""
    user, team = add_user(db), add_team(db)
    db.execute(insert(Membership).values(user_id=user.id, team_id=team.id, role=Role.VIEWER))
    db.execute(delete(Membership).where(Membership.user_id == user.id))
    assert db.scalar(select(func.count()).select_from(Membership)) == 0
    assert db.scalar(select(func.count()).select_from(Team)) == 1
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_deleting_a_user_deletes_their_memberships_but_not_the_team(db: Session):
    user, team = add_user(db), add_team(db)
    db.execute(insert(Membership).values(user_id=user.id, team_id=team.id, role=Role.VIEWER))
    db.execute(delete(User).where(User.id == user.id))
    assert db.scalar(select(func.count()).select_from(Membership)) == 0
    assert db.scalar(select(func.count()).select_from(Team)) == 1


def test_roles_are_stored_as_readable_text(db: Session):
    db.add(Membership(user=add_user(db), team=add_team(db), role=Role.MAINTAINER))
    db.flush()
    assert db.scalar(text("SELECT role::text FROM memberships")) == "maintainer"
