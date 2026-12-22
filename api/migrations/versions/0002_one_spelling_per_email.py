"""One spelling per email address: lowercase, plain ASCII.

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # If two rows differ only in capital letters, this stops with a "duplicate key" error and
    # changes nothing. That is on purpose: which account to keep is a decision for a person.
    op.execute(sa.text("UPDATE users SET email = lower(email) WHERE email <> lower(email)"))
    op.create_check_constraint(
        op.f("ck_users_email_is_lowercase_ascii"),
        "users",
        "email = lower(email) AND octet_length(email) = char_length(email)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_users_email_is_lowercase_ascii"), "users", type_="check")
