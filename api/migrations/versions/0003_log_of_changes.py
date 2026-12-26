"""A log of every change to a team, which can only grow.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

team_role = postgresql.ENUM(name="team_role", create_type=False)  # exists since 0001


def upgrade() -> None:
    op.create_table(
        "changes",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column(
            "action",
            sa.Enum(
                "team_created",
                "member_added",
                "role_changed",
                "member_removed",
                name="change_action",
            ),
            nullable=False,
        ),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("team_id", sa.Uuid(), nullable=False),
        sa.Column("person_id", sa.Uuid(), nullable=True),
        sa.Column("old_role", team_role, nullable=True),
        sa.Column("new_role", team_role, nullable=True),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name=op.f("fk_changes_actor_id_users")),
        sa.ForeignKeyConstraint(["team_id"], ["teams.id"], name=op.f("fk_changes_team_id_teams")),
        sa.ForeignKeyConstraint(
            ["person_id"], ["users.id"], name=op.f("fk_changes_person_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_changes")),
    )
    op.create_index(op.f("ix_changes_team_id"), "changes", ["team_id"])
    # This stops mistakes and stolen API access, not the owner of the database: whoever may
    # change tables can also remove this rule.
    op.execute("""
        CREATE FUNCTION refuse_to_rewrite_history() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'the log of changes can only grow';
        END $$
    """)
    op.execute("""
        CREATE TRIGGER changes_can_only_grow BEFORE UPDATE OR DELETE OR TRUNCATE ON changes
        FOR EACH STATEMENT EXECUTE FUNCTION refuse_to_rewrite_history()
    """)


def downgrade() -> None:
    op.drop_table("changes")  # takes its trigger along
    op.execute("DROP FUNCTION refuse_to_rewrite_history()")
    op.execute("DROP TYPE change_action")
