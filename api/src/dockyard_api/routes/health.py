"""Endpoints Kubernetes uses to check on the API (the same idea as podinfo's probes)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from dockyard_api import __version__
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
