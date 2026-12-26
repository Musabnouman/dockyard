"""Sign-in with OpenID Connect: the authorization code flow with PKCE.

The API does the whole exchange with the identity provider itself (the "backend for frontend"
pattern). The browser never holds a token, only a signed, HttpOnly session cookie that page
scripts cannot read. Each check below exists because skipping it enables a known attack;
tests/test_auth.py attacks every one of them.
"""

import base64
import hashlib
import hmac
import logging
import secrets
import time
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any, Literal
from urllib.parse import urlencode, urlsplit

import httpx2
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, Response
from joserfc import jwt
from joserfc.errors import InvalidKeyIdError, JoseError
from joserfc.jwk import KeySet
from sqlalchemy import select
from sqlalchemy.orm import Session

from dockyard_api.config import Settings, get_settings
from dockyard_api.db import get_db
from dockyard_api.models import User

HTTP_TIMEOUT_SECONDS = 5  # every call to the identity provider is bounded
ALLOWED_ALGORITHMS = ["RS256"]  # never "none", never HMAC: blocks the algorithm-confusion attack
CLOCK_SKEW_SECONDS = 60  # tolerate one minute of difference between our clock and the provider's
LOGIN_WINDOW_SECONDS = 600  # a sign-in must finish within 10 minutes of starting
SCOPES = "openid email profile"
LOOPBACK = {"localhost", "127.0.0.1", "::1"}  # different names for "this computer"

logger = logging.getLogger(__name__)

router = APIRouter(tags=["auth"])
SettingsDep = Annotated[Settings, Depends(get_settings)]
DbDep = Annotated[Session, Depends(get_db)]


# What the sign-in page is told. The page turns each code into a sentence. Sending the sentence
# itself would let anyone put words in Dockyard's mouth by sharing a crafted link.
Problem = Literal["cancelled", "expired", "not-invited", "unavailable", "refused"]


class SignInRefused(Exception):
    """The sign-in cannot be trusted, or the person is not allowed into Dockyard.

    The reason goes to the server's log, the short code to the browser.
    """

    def __init__(self, reason: str, problem: Problem = "refused") -> None:
        super().__init__(reason)
        self.problem = problem


@dataclass(frozen=True)
class Provider:
    authorization_endpoint: str  # the browser is sent here
    token_endpoint: str  # the API calls this one ...
    jwks_uri: str  # ... and this one


def _server_side(url: str, settings: Settings) -> str:
    """Rewrite a provider address for calls the API makes itself (see oidc_internal_url)."""
    if settings.oidc_internal_url and url.startswith(settings.oidc_issuer):
        return settings.oidc_internal_url.rstrip("/") + url[len(settings.oidc_issuer) :]
    return url


def read_discovery(settings: Settings, timeout: float) -> dict[str, Any]:
    """The document in which the provider says where everything is."""
    url = _server_side(settings.oidc_issuer, settings) + "/.well-known/openid-configuration"
    return httpx2.get(url, timeout=timeout).raise_for_status().json()


@lru_cache
def get_provider() -> Provider:
    """Read the provider's discovery document once."""
    settings = get_settings()
    document = read_discovery(settings, HTTP_TIMEOUT_SECONDS)
    # OpenID Connect Discovery 1.0, section 4.3: the issuer in the document must equal the one
    # we expect, or we may be talking to an impostor.
    if document["issuer"] != settings.oidc_issuer:
        raise RuntimeError(f"issuer mismatch: expected {settings.oidc_issuer!r}")
    return Provider(
        authorization_endpoint=document["authorization_endpoint"],
        token_endpoint=_server_side(document["token_endpoint"], settings),
        jwks_uri=_server_side(document["jwks_uri"], settings),
    )


_signing_keys: dict[str, KeySet] = {}


def get_signing_keys(refresh: bool = False) -> KeySet:
    """The provider's public signing keys, cached between sign-ins."""
    if refresh or "current" not in _signing_keys:
        response = httpx2.get(get_provider().jwks_uri, timeout=HTTP_TIMEOUT_SECONDS)
        _signing_keys["current"] = KeySet.import_key_set(response.raise_for_status().json())
    return _signing_keys["current"]


def verify_id_token(id_token: str, expected_nonce: str, settings: Settings) -> dict[str, Any]:
    """Return the ID token's claims, but only if every check passes."""
    try:
        try:
            token = jwt.decode(id_token, get_signing_keys(), algorithms=ALLOWED_ALGORITHMS)
        except InvalidKeyIdError:
            # Signed with a key we have not seen: the provider may have rotated its keys.
            token = jwt.decode(
                id_token, get_signing_keys(refresh=True), algorithms=ALLOWED_ALGORITHMS
            )
        claims = dict(token.claims)
        jwt.JWTClaimsRegistry(
            leeway=CLOCK_SKEW_SECONDS,
            iss={"essential": True, "value": settings.oidc_issuer},  # who issued it
            aud={"essential": True, "value": settings.oidc_client_id},  # who it is for
            sub={"essential": True},  # whom it is about
            exp={"essential": True},  # not expired
            iat={"essential": True},  # not issued in the future
            nonce={"essential": True, "value": expected_nonce},  # made for THIS sign-in
        ).validate(claims)
    except (JoseError, ValueError) as error:
        raise SignInRefused(f"the ID token failed verification ({error})") from error

    # OpenID Connect Core 1.0, section 3.1.3.7: reject a token that is also addressed to parties
    # we do not trust, and one that names a different authorized party. joserfc accepts an
    # audience list as long as we are in it, so this check is ours.
    audiences = [claims["aud"]] if isinstance(claims["aud"], str) else list(claims["aud"])
    if audiences != [settings.oidc_client_id]:
        raise SignInRefused("the ID token is also addressed to other parties")
    if claims.get("azp", settings.oidc_client_id) != settings.oidc_client_id:
        raise SignInRefused("the ID token was issued to a different client")
    return claims


def link_user(db: Session, claims: dict[str, Any]) -> User:
    """Find the Dockyard user for this person. Dockyard is invite-only."""
    user = db.scalar(select(User).where(User.subject == claims["sub"]))
    if user is not None:
        return user  # a returning person, recognised by the provider's permanent id
    if claims.get("email_verified") is not True:
        raise SignInRefused("the identity provider has not verified this email address")
    email = str(claims.get("email", ""))
    if not email.isascii():
        # Checked before lower(): some lookalike letters lowercase to plain ones.
        raise SignInRefused("this email address contains characters Dockyard does not accept")
    user = db.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        raise SignInRefused(f"{email!r} has not been invited to Dockyard", "not-invited")
    if user.subject is not None:
        raise SignInRefused("this email address is already linked to a different sign-in")
    user.subject = claims["sub"]  # first sign-in: tie the invitation to this identity for good
    return user


def pkce_challenge(verifier: str) -> str:
    """PKCE (RFC 7636, S256): the provider sees the hash first and the original only at the end,
    so a stolen authorization code is useless without the verifier this API kept."""
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def _callback_url(settings: Settings) -> str:
    return settings.public_url.rstrip("/") + "/auth/callback"


def _back_to_sign_in(problem: Problem) -> RedirectResponse:
    return RedirectResponse(f"/sign-in?problem={problem}", status_code=303)


@router.get("/auth/login")
def login(request: Request, settings: SettingsDep) -> RedirectResponse:
    """Start a sign-in: remember three secrets in the session, send the browser to the provider."""
    here, public = request.url.hostname, urlsplit(settings.public_url).hostname
    if here != public and {here, public} <= LOOPBACK:
        # Opened as "localhost" while the provider sends people back to "127.0.0.1". Browsers
        # keep separate cookies for the two, so continue under the name that will come back.
        return RedirectResponse(settings.public_url.rstrip("/") + "/auth/login", 302)
    try:
        provider = get_provider()
    except httpx2.HTTPError as error:
        logger.error("the identity provider does not answer: %s", error)
        return _back_to_sign_in("unavailable")
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    request.session.clear()  # a sign-in always starts from an empty session
    request.session["pending"] = {
        "state": state,
        "nonce": nonce,
        "verifier": verifier,
        "started": int(time.time()),
    }
    query = urlencode(
        {
            "response_type": "code",
            "client_id": settings.oidc_client_id,
            "redirect_uri": _callback_url(settings),
            "scope": SCOPES,
            "state": state,  # comes back unchanged: proves the callback answers OUR request
            "nonce": nonce,  # comes back inside the signed ID token: blocks token replay
            "code_challenge": pkce_challenge(verifier),
            "code_challenge_method": "S256",
        }
    )
    return RedirectResponse(f"{provider.authorization_endpoint}?{query}", status_code=302)


def exchange_code(code: str, verifier: str, settings: Settings) -> dict[str, Any]:
    """Trade the one-time authorization code for tokens, server to server."""
    response = httpx2.post(
        get_provider().token_endpoint,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": _callback_url(settings),
            "code_verifier": verifier,
        },
        auth=(settings.oidc_client_id, settings.oidc_client_secret.get_secret_value()),
        timeout=HTTP_TIMEOUT_SECONDS,
    )
    if response.status_code != 200:
        raise SignInRefused(f"the provider refused the code exchange (HTTP {response.status_code})")
    return response.json()


@router.get("/auth/callback")
def callback(
    request: Request,
    db: DbDep,
    settings: SettingsDep,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    """The provider sends the browser back here with a one-time code.

    A browser is looking at this address, so failures lead to the sign-in page, not to raw JSON.
    """
    pending = request.session.pop("pending", None)  # usable once: a replayed callback finds nothing
    if error:
        logger.warning("the identity provider reported %r", error[:200])
        return _back_to_sign_in("cancelled" if error == "access_denied" else "refused")
    if (
        not pending
        or not code
        or not state
        or not hmac.compare_digest(state.encode(), pending["state"].encode())  # constant time
        or time.time() - pending["started"] > LOGIN_WINDOW_SECONDS
    ):
        return _back_to_sign_in("expired")
    try:
        tokens = exchange_code(code, pending["verifier"], settings)
        claims = verify_id_token(str(tokens.get("id_token", "")), pending["nonce"], settings)
        user = link_user(db, claims)
    except SignInRefused as refusal:
        logger.warning("sign-in refused: %s", refusal)
        return _back_to_sign_in(refusal.problem)
    except httpx2.HTTPError as failure:
        logger.error("the identity provider does not answer: %s", failure)
        return _back_to_sign_in("unavailable")
    db.commit()
    request.session.clear()
    request.session["user_id"] = str(user.id)
    return RedirectResponse(settings.after_login_url, status_code=303)


@router.post("/auth/logout", status_code=204)
def logout(request: Request) -> Response:
    request.session.clear()
    return Response(status_code=204)


def get_current_user(request: Request, db: DbDep) -> User:
    """The signed-in user, or 401. Every protected endpoint depends on this."""
    try:
        user_id = uuid.UUID(request.session.get("user_id", ""))
    except ValueError:
        user_id = None
    user = db.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(status_code=401, detail="sign in first")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
