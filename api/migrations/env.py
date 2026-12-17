"""Alembic runs this file to connect to the database before applying migrations."""

from alembic import context

from dockyard_api.db import get_engine
from dockyard_api.models import Base

target_metadata = Base.metadata


def run_migrations(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    raise SystemExit("Offline (SQL script) mode is not used in Dockyard.")

# Tests hand Alembic their own connection; otherwise use the app's configured database.
connection = context.config.attributes.get("connection")
if connection is not None:
    run_migrations(connection)
else:
    with get_engine().connect() as connection:
        run_migrations(connection)
        connection.commit()
