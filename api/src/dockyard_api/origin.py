"""Refuse changes requested by other websites (cross-site request forgery).

The session cookie's SameSite=Lax setting already blocks most of these, but browsers treat
app.example.com and dockyard.example.com as the SAME site. Dockyard hosts other people's apps,
often under one company domain, so a hostile or hacked app could otherwise act as whoever is
signed in to Dockyard. Browsers always say which page a change came from; we check it.
"""

from urllib.parse import urlsplit

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

READ_ONLY = {"GET", "HEAD", "OPTIONS"}
DEFAULT_PORTS = {"http": 80, "https": 443}


def origin_of(url: str) -> str:
    """The scheme, host and port of an address, written the way browsers write it."""
    parts = urlsplit(url)
    port = "" if parts.port in (None, DEFAULT_PORTS.get(parts.scheme)) else f":{parts.port}"
    return f"{parts.scheme}://{parts.hostname}{port}"


class OriginCheck:
    def __init__(self, app: ASGIApp, public_url: str) -> None:
        self.app = app
        self.allowed = origin_of(public_url)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in READ_ONLY:
            headers = Headers(scope=scope)
            origin, fetch_site = headers.get("origin"), headers.get("sec-fetch-site")
            # Neither header: not a browser (curl, a script), so there is no cookie to abuse.
            foreign_origin = origin is not None and origin != self.allowed
            foreign_fetch = fetch_site not in (None, "same-origin", "none")
            if foreign_origin or foreign_fetch:
                refusal = JSONResponse({"detail": "request came from another site"}, 403)
                await refusal(scope, receive, send)
                return
        await self.app(scope, receive, send)
