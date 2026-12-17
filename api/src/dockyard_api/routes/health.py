"""Endpoints Kubernetes uses to check on the API (the same idea as podinfo's probes)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from dockyard_api import __version__
from dockyard_api.config import Settings, get_settings

router = APIRouter(tags=["health"])

# "Give this endpoint the settings": FastAPI calls get_settings() and passes the result in.
SettingsDep = Annotated[Settings, Depends(get_settings)]


@router.get("/healthz")
def healthz() -> dict[str, str]:
    """Liveness: the process is alive. Kubernetes restarts the container if this stops answering."""
    return {"status": "ok"}


@router.get("/readyz")
def readyz() -> dict[str, str]:
    """Readiness: the API can serve requests. From step 2.2 this also checks the database."""
    return {"status": "ready"}


@router.get("/api/version")
def version(settings: SettingsDep) -> dict[str, str]:
    """Which build is running, and where."""
    return {"version": __version__, "environment": settings.environment}
