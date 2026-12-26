"""The tables. Everything Dockyard manages will belong to a team, from the first table on."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Identity,
    MetaData,
    SmallInteger,
    String,
    false,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

# Predictable constraint names, so migrations can refer to them (e.g. "uq_teams_slug").
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


# Team slugs become part of Kubernetes namespace names (e.g. "payments-staging").
SLUG_PATTERN = "^[a-z][a-z0-9-]{1,38}[a-z0-9]$"

# Every team has a container in the yard, painted in one of this many colours. The database only
# knows their numbers; web/src/paints.ts knows what they look like.
PAINTS = 8


class Role(enum.StrEnum):
    """What a person may do in one team, from least to most powerful (the order matters)."""

    VIEWER = "viewer"  # can look at the team's services
    DEVELOPER = "developer"  # can also deploy to preview and staging
    MAINTAINER = "maintainer"  # can also approve production releases and manage members

    def at_least(self, minimum: "Role") -> bool:
        ranking = list(Role)
        return ranking.index(self) >= ranking.index(minimum)

    def _no_text_order(self, other: object) -> bool:
        raise TypeError("compare roles with at_least(): as text, 'viewer' ranks above 'maintainer'")

    # Roles are text, so < and >= would silently compare them alphabetically. Forbid it.
    __lt__ = __le__ = __gt__ = __ge__ = _no_text_order


class Action(enum.StrEnum):
    """What the log of changes can say."""

    TEAM_CREATED = "team_created"
    MEMBER_ADDED = "member_added"
    ROLE_CHANGED = "role_changed"
    MEMBER_REMOVED = "member_removed"


def one_of(choices: type[enum.StrEnum], name: str) -> Enum:
    """A column that holds one of these words. The database refuses every other word."""
    return Enum(choices, name=name, values_callable=lambda words: [word.value for word in words])


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        # One spelling per address. Otherwise "Alice@x.com" and "alice@x.com" are two people, and
        # lookalike letters (the Kelvin sign lowercases to a plain "k") can match someone else.
        CheckConstraint(
            "email = lower(email) AND octet_length(email) = char_length(email)",
            name="email_is_lowercase_ascii",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # The identity provider's permanent id for this person (the "sub" claim). Empty until
    # their first login, when it is linked to the invited email address.
    subject: Mapped[str | None] = mapped_column(String(255), unique=True)
    email: Mapped[str] = mapped_column(String(320), unique=True)
    display_name: Mapped[str] = mapped_column(String(200))
    is_platform_admin: Mapped[bool] = mapped_column(default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    memberships: Mapped[list["Membership"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class Team(Base):
    __tablename__ = "teams"
    __table_args__ = (
        # The database itself refuses names Kubernetes could not use.
        CheckConstraint(f"slug ~ '{SLUG_PATTERN}'", name="slug_is_dns_safe"),
        CheckConstraint(f"color >= 0 AND color < {PAINTS}", name="color_is_a_paint"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    color: Mapped[int] = mapped_column(SmallInteger, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    memberships: Mapped[list["Membership"]] = relationship(
        back_populates="team", cascade="all, delete-orphan"
    )


class Membership(Base):
    """A user's role in one team: at most one row per (user, team) pair."""

    __tablename__ = "memberships"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    team_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("teams.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[Role] = mapped_column(one_of(Role, "team_role"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="memberships")
    team: Mapped[Team] = relationship(back_populates="memberships")


class Change(Base):
    """One line in the log: who did what in which team, and when.

    It is written in the same transaction as the change itself, so there is never one without the
    other. The database refuses to alter or delete a line (migration 0003), and because a line
    points to people and teams, it also refuses to delete those while the log mentions them.
    """

    __tablename__ = "changes"

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    action: Mapped[Action] = mapped_column(one_of(Action, "change_action"))
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    team_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("teams.id"), index=True)
    person_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    old_role: Mapped[Role | None] = mapped_column(one_of(Role, "team_role"))
    new_role: Mapped[Role | None] = mapped_column(one_of(Role, "team_role"))
