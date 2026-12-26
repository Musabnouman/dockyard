"""A colour for every team.

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "teams", sa.Column("color", sa.SmallInteger(), server_default="0", nullable=False)
    )
    # Teams from before get different colours too, in the order in which they were created.
    op.execute("""
        UPDATE teams SET color = (numbered.position - 1) % 8
        FROM (SELECT id, row_number() OVER (ORDER BY created_at, slug) AS position FROM teams)
            AS numbered
        WHERE teams.id = numbered.id
    """)
    op.create_check_constraint(
        op.f("ck_teams_color_is_a_paint"), "teams", "color >= 0 AND color < 8"
    )


def downgrade() -> None:
    op.drop_column("teams", "color")
