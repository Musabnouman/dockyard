"""Endpoints Kubernetes uses to check on the API (the same idea as podinfo's probes)."""

import time
from datetime import UTC, datetime
from typing import Annotated

import httpx2
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from dockyard_api import __version__
from dockyard_api.auth import CurrentUser, read_discovery
from dockyard_api.config import Settings, get_settings
from dockyard_api.db import get_db

router = APIRouter(tags=["health"])

# "Give this endpoint X": FastAPI calls the function inside Depends() and passes the result in.
SettingsDep = Annotated[Settings, Depends(get_settings)]
DbDep = Annotated[Session, Depends(get_db)]


@router.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness: the process is alive. Kubernetes restarts the container if this stops answering."""
    return {"status": "ok"}


@router.get("/readyz")
def readyz(db: DbDep) -> dict[str, str]:
    """Readiness: the API can do real work, which means the database answers.

    A 503 here makes Kubernetes stop sending traffic to this copy without restarting it.
    """
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        raise HTTPException(status_code=503, detail="database unavailable") from error
    return {"status": "ready"}


@router.get("/api/version")
def version(settings: SettingsDep) -> dict[str, str]:
    """Which build is running, and where."""
    return {"version": __version__, "environment": settings.environment}


RUNNING_SINCE = datetime.now(UTC)  # when this copy of the API started
PATIENCE_SECONDS = 2


class ServicesOut(BaseModel):
    """For the overview page. Milliseconds are how long an answer took, null means there was none."""

    version: str
    environment: str
    running_since: datetime
    database_ms: float
    sign_in_ms: float | None


@router.get("/api/services")
def services(_: CurrentUser, settings: SettingsDep, db: DbDep) -> ServicesOut:
    start = time.perf_counter()
    db.execute(text("SELECT 1"))
    database = time.perf_counter() - start
    start = time.perf_counter()
    try:
        read_discovery(settings, PATIENCE_SECONDS)
        sign_in = time.perf_counter() - start
    except (httpx2.HTTPError, ValueError):
        sign_in = None
    return ServicesOut(
        version=__version__,
        environment=settings.environment,
        running_since=RUNNING_SINCE,
        database_ms=round(database * 1000, 1),
        sign_in_ms=None if sign_in is None else round(sign_in * 1000, 1),
    )
