"""Builds the FastAPI application. Uvicorn (the web server) imports `app` from here."""

from fastapi import FastAPI

from dockyard_api import __version__
from dockyard_api.routes import health


def create_app() -> FastAPI:
    app = FastAPI(title="Dockyard API", version=__version__)
    app.include_router(health.router)
    return app


app = create_app()
