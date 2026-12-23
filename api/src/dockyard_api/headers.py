"""Rules for the browser, sent as headers with every response.

They are a second line of defence. If a bug ever lets an attacker slip a script or a frame into
a page, the browser itself refuses to run it or show it.
"""

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

CONTENT_RULES = [
    "default-src 'none'",  # everything is forbidden unless a line below allows it
    "script-src 'self'",  # only Dockyard's own script files, never a script inside the page
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    "connect-src 'self'",  # pages may call this API and nothing else
    "form-action 'none'",  # our script sends every form; the browser itself never may
    "base-uri 'none'",
    "frame-ancestors 'none'",  # nobody may show Dockyard inside their page (clickjacking)
    "require-trusted-types-for 'script'",  # page code cannot turn plain text into a script
]

SECURITY_HEADERS = {
    "Content-Security-Policy": "; ".join(CONTENT_RULES),
    "X-Content-Type-Options": "nosniff",  # believe our content types, do not guess
    "Referrer-Policy": "same-origin",  # do not tell other sites which page a link was on
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",  # hosted apps cannot embed our files either
}


def cache_rule(path: str, status: int) -> str:
    if path.startswith("/assets/") and status < 400:
        return "public, max-age=31536000, immutable"  # their names change when their content does
    if path.startswith(("/api/", "/auth/")):
        return "no-store"  # personal data: never written to disk, gone after signing out
    return "no-cache"  # pages: check every time, so a new version shows up at once


class SecurityHeaders:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in SECURITY_HEADERS.items():
                    headers[name] = value
                headers["Cache-Control"] = cache_rule(scope["path"], message["status"])
            await send(message)

        await self.app(scope, receive, send_with_headers)
