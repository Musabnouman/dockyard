"""Alembic runs this file to connect to the database before applying migrations."""

import time

from alembic import context
from sqlalchemy import Connection, text
from sqlalchemy.exc import OperationalError

from dockyard_api.db import get_engine
from dockyard_api.models import Base

target_metadata = Base.metadata

ONE_AT_A_TIME = 20261226  # any number, as long as nothing else in this database uses it
PATIENCE_SECONDS = 60


def run_migrations(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


def connect() -> Connection:
    """When everything starts at the same moment, the database is often the last one ready."""
    deadline = time.monotonic() + PATIENCE_SECONDS
    while True:
        try:
            return get_engine().connect()
        except OperationalError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.5)


if context.is_offline_mode():
    raise SystemExit("Offline (SQL script) mode is not used in Dockyard.")

# Tests hand Alembic their own connection; otherwise use the app's configured database.
connection = context.config.attributes.get("connection")
if connection is not None:
    run_migrations(connection)
else:
    with connect() as connection:
        # Several copies of Dockyard can start at the same moment. The first one gets this lock and
        # changes the tables. The others wait here and then find nothing left to do.
        connection.execute(text(f"SELECT pg_advisory_xact_lock({ONE_AT_A_TIME})"))
        run_migrations(connection)
        connection.commit()
