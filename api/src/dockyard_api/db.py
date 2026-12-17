"""Database connection: one connection pool per process, one session per request."""

from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from dockyard_api.config import get_settings

# Give up on a database that does not answer within a few seconds. Without a limit, a dead
# database makes every readiness check hang, each one holding a worker thread, until the
# whole API stalls. (libpq's minimum is 2 seconds.)
CONNECT_TIMEOUT_SECONDS = 3


@lru_cache
def get_engine() -> Engine:
    """Created on first use, not at import, so tests can point the app at their own database."""
    url = get_settings().database_url.get_secret_value()
    return create_engine(
        url,
        # Test each pooled connection before use, so a restarted database does not turn
        # into errors on the next few requests.
        pool_pre_ping=True,
        # Wait at most 5 seconds for a free connection from the pool.
        pool_timeout=5,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )


def get_db() -> Iterator[Session]:
    """Give each request its own session, and always close it afterwards."""
    with Session(get_engine()) as session:
        yield session
