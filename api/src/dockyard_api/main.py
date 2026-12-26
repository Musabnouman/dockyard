"""Builds the FastAPI application.

Run with: uvicorn dockyard_api.main:create_app --factory
(a factory, so importing this module never reads settings or opens connections)
"""

import mimetypes

from fastapi import FastAPI
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.sessions import SessionMiddleware

from dockyard_api import __version__, auth
from dockyard_api.config import get_settings
from dockyard_api.headers import SecurityHeaders
from dockyard_api.origin import OriginCheck
from dockyard_api.routes import health, me, overview, teams

SESSION_COOKIE = "dockyard_session"
MIN_SESSION_SECRET_LENGTH = 32

# Python asks the operating system what an ending stands for. It does not know all of these, and
# some computers claim that scripts are plain text. Browsers would then refuse to run ours.
FILE_TYPES = {
    ".css": "text/css",
    ".js": "text/javascript",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
}


def create_app() -> FastAPI:
    settings = get_settings()
    secret = settings.session_secret.get_secret_value()
    if len(secret) < MIN_SESSION_SECRET_LENGTH:
        # Refuse to start rather than sign session cookies with an empty or guessable key.
        raise RuntimeError(
            f"DOCKYARD_SESSION_SECRET must be set to at least {MIN_SESSION_SECRET_LENGTH} characters"
        )
    # FastAPI's own /docs pages load scripts from a public CDN, which would then run with the
    # signed-in person's rights. The description they show stays available at /openapi.json.
    app = FastAPI(title="Dockyard API", version=__version__, docs_url=None, redoc_url=None)
    app.add_middleware(
        SessionMiddleware,
        secret_key=secret,
        session_cookie=SESSION_COOKIE,
        max_age=settings.session_max_age_seconds,  # also enforced when the cookie is read back
        same_site="lax",  # not sent on cross-site POSTs; OriginCheck covers sibling sites
        https_only=settings.cookie_secure,
    )
    app.add_middleware(OriginCheck, public_url=settings.public_url)
    # Sends text at about a third of its size. Compressing can betray a secret that stands next to
    # text an attacker chose (the BREACH attack), so no answer may ever contain a secret.
    app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=6)
    app.add_middleware(SecurityHeaders)  # added last, so it wraps every answer, refusals too
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(me.router)
    app.include_router(overview.router)
    app.include_router(teams.router)
    app.include_router(teams.team_router)
    if settings.web_dir is not None:
        for ending, file_type in FILE_TYPES.items():
            mimetypes.add_type(file_type, ending)
        # Pages and API share one address, so the session cookie just works and no other site
        # ever needs permission to call the API. Addresses the API does not know, such as
        # /teams/payments, get index.html: the page then shows the right team itself.
        app.frontend("/", directory=settings.web_dir, fallback="index.html", check_dir=True)
    return app
