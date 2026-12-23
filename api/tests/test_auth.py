"""Sign-in. Every check in auth.py is attacked here, offline: a key generated in this file plays
the identity provider, so no network and no Dex are needed."""

import base64
import hashlib
import hmac
import json
import logging
import time
from urllib.parse import parse_qs, urlparse

import httpx2
import pytest
from fastapi.testclient import TestClient
from joserfc import jwt
from joserfc.jwk import KeySet, RSAKey
from sqlalchemy.orm import Session

from dockyard_api import auth
from dockyard_api.config import Settings, get_settings
from dockyard_api.main import create_app
from dockyard_api.models import Membership, Role, Team, User

SETTINGS = Settings(environment="test")
PROVIDER_KEY = RSAKey.generate_key(2048, auto_kid=True)  # stands in for Dex's signing key


@pytest.fixture(autouse=True)
def fake_provider(monkeypatch: pytest.MonkeyPatch):
    """Point auth.py at a fake identity provider that signs with PROVIDER_KEY."""
    monkeypatch.setattr(
        auth,
        "get_provider",
        lambda: auth.Provider(
            "http://idp.test/auth", "http://idp.test/token", "http://idp.test/keys"
        ),
    )
    monkeypatch.setattr(auth, "get_signing_keys", lambda refresh=False: KeySet([PROVIDER_KEY]))


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def id_token(key: RSAKey = PROVIDER_KEY, header: dict | None = None, **claims) -> str:
    """A signed ID token for Alice; pass claim=value to change one, claim=None to drop it."""
    now = int(time.time())
    body = {
        "iss": SETTINGS.oidc_issuer,
        "aud": SETTINGS.oidc_client_id,
        "sub": "subject-alice",
        "exp": now + 300,
        "iat": now,
        "nonce": "nonce-1",
        "email": "alice@example.com",
        "email_verified": True,
    }
    body.update(claims)
    body = {name: value for name, value in body.items() if value is not None}
    return jwt.encode(header or {"alg": "RS256", "kid": PROVIDER_KEY.kid}, body, key)


def verify(token: str, nonce: str = "nonce-1") -> dict:
    return auth.verify_id_token(token, nonce, SETTINGS)


# --- The ID token checks -----------------------------------------------------------------


def test_a_valid_token_is_accepted():
    assert verify(id_token())["sub"] == "subject-alice"


@pytest.mark.parametrize(
    "claims",
    [
        {"exp": int(time.time()) - 3600},  # expired an hour ago
        {"iat": int(time.time()) + 3600},  # "issued" an hour in the future
        {"iss": "http://evil.test"},  # issued by someone else
        {"aud": "another-app"},  # meant for another application
        {"aud": ["dockyard", "another-app"]},  # also meant for another application
        {"azp": "another-app"},  # handed to another application
        {"nonce": None},  # not tied to any sign-in
        {"sub": None},  # about nobody
    ],
    ids=["expired", "future", "issuer", "audience", "extra-audience", "azp", "no-nonce", "no-sub"],
)
def test_a_token_with_a_bad_claim_is_refused(claims: dict):
    with pytest.raises(auth.SignInRefused):
        verify(id_token(**claims))


def test_a_token_made_for_another_sign_in_is_refused():
    with pytest.raises(auth.SignInRefused):
        verify(id_token(), nonce="nonce-of-another-sign-in")


def test_a_token_signed_by_an_attacker_using_our_key_id_is_refused():
    attacker = RSAKey.generate_key(2048)
    forged = id_token(key=attacker, header={"alg": "RS256", "kid": PROVIDER_KEY.kid})
    with pytest.raises(auth.SignInRefused):
        verify(forged)


def test_an_unsigned_token_is_refused():
    claims = json.loads(base64.urlsafe_b64decode(id_token().split(".")[1] + "=="))
    unsigned = b64(b'{"alg":"none"}') + "." + b64(json.dumps(claims).encode()) + "."
    with pytest.raises(auth.SignInRefused):
        verify(unsigned)


def test_an_hmac_token_signed_with_our_public_key_is_refused():
    """The algorithm-confusion attack: anyone can download the public key and use it as an
    HMAC secret. Accepting HS256 here would let anyone forge tokens."""
    header = b64(json.dumps({"alg": "HS256", "kid": PROVIDER_KEY.kid}).encode())
    payload = id_token().split(".")[1]
    signing_input = f"{header}.{payload}"
    secret = PROVIDER_KEY.as_pem(private=False)
    signature = b64(hmac.new(secret, signing_input.encode(), hashlib.sha256).digest())
    with pytest.raises(auth.SignInRefused):
        verify(f"{signing_input}.{signature}")


def test_garbage_is_refused():
    with pytest.raises(auth.SignInRefused):
        verify("this-is-not-a-token")


# --- Linking a signed-in person to an invited Dockyard user -------------------------------


def invite(db: Session, email: str, subject: str | None = None) -> User:
    user = User(email=email, display_name=email.split("@")[0].title(), subject=subject)
    db.add(user)
    db.flush()
    return user


def test_first_sign_in_links_the_invited_email(db: Session):
    alice = invite(db, "alice@example.com")
    assert auth.link_user(db, verify(id_token())) is alice
    assert alice.subject == "subject-alice"


def test_the_email_match_ignores_case(db: Session):
    alice = invite(db, "alice@example.com")
    assert auth.link_user(db, verify(id_token(email="Alice@Example.COM"))) is alice


def test_a_lookalike_letter_does_not_match_someone_elses_invitation(db: Session):
    """The Kelvin sign looks like a K and Python lowercases it to a plain "k"."""
    invite(db, "mike@example.com")
    with pytest.raises(auth.SignInRefused, match="characters"):
        auth.link_user(db, verify(id_token(email="mi\u212ae@example.com", sub="subject-attacker")))


def test_a_returning_person_is_found_by_subject_even_after_an_email_change(db: Session):
    alice = invite(db, "alice@example.com", subject="subject-alice")
    assert auth.link_user(db, verify(id_token(email="new-address@example.com"))) is alice


def test_an_unverified_email_is_refused(db: Session):
    invite(db, "alice@example.com")
    with pytest.raises(auth.SignInRefused, match="not verified"):
        auth.link_user(db, verify(id_token(email_verified=False)))


def test_an_uninvited_person_is_refused(db: Session):
    with pytest.raises(auth.SignInRefused, match="not been invited"):
        auth.link_user(db, verify(id_token(email="eve@example.com", sub="subject-eve")))


def test_an_email_already_linked_to_another_identity_is_refused(db: Session):
    invite(db, "alice@example.com", subject="subject-of-the-real-alice")
    with pytest.raises(auth.SignInRefused, match="already linked"):
        auth.link_user(db, verify(id_token(sub="subject-of-an-impostor")))


# --- The whole browser flow ---------------------------------------------------------------


def start_sign_in(client: TestClient) -> tuple[dict, object]:
    response = client.get("/auth/login", follow_redirects=False)
    assert response.status_code == 302
    query = parse_qs(urlparse(response.headers["location"]).query)
    return {name: values[0] for name, values in query.items()}, response


def sign_in(client: TestClient, monkeypatch: pytest.MonkeyPatch, **claims):
    params, _ = start_sign_in(client)
    sent = {}

    def fake_exchange(code: str, verifier: str, settings: Settings) -> dict:
        sent.update(code=code, verifier=verifier)
        return {"id_token": id_token(nonce=params["nonce"], **claims)}

    monkeypatch.setattr(auth, "exchange_code", fake_exchange)
    response = client.get(
        f"/auth/callback?code=one-time-code&state={params['state']}", follow_redirects=False
    )
    return response, params, sent


def problem(response) -> str:
    """The code a failed sign-in sends the browser back to the sign-in page with."""
    assert response.status_code == 303
    location = urlparse(response.headers["location"])
    assert (location.scheme, location.netloc, location.path) == ("", "", "/sign-in")
    [code] = parse_qs(location.query)["problem"]
    return code


def add_teams(db: Session) -> None:
    alice = invite(db, "alice@example.com")
    bob = invite(db, "bob@example.com", subject="subject-bob")
    payments, search = Team(slug="payments", name="Payments"), Team(slug="search", name="Search")
    db.add_all(
        [
            payments,
            search,
            Membership(user=alice, team=payments, role=Role.DEVELOPER),
            Membership(user=bob, team=search, role=Role.MAINTAINER),
        ]
    )
    db.flush()


def test_sign_in_starts_with_state_nonce_and_pkce(client: TestClient):
    params, response = start_sign_in(client)
    assert response.headers["location"].startswith("http://idp.test/auth?")
    assert params["response_type"] == "code"
    assert params["client_id"] == SETTINGS.oidc_client_id
    assert params["redirect_uri"] == SETTINGS.public_url + "/auth/callback"
    assert params["code_challenge_method"] == "S256"
    assert len(params["state"]) >= 40 and len(params["nonce"]) >= 40
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_a_full_sign_in_shows_only_my_own_teams(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
):
    add_teams(db)
    response, params, sent = sign_in(client, monkeypatch)
    assert response.status_code == 303
    # PKCE: the verifier sent at the end must hash to the challenge sent at the start.
    assert auth.pkce_challenge(sent["verifier"]) == params["code_challenge"]
    me = client.get("/api/me")
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"
    assert me.json()["teams"] == [{"slug": "payments", "name": "Payments", "role": "developer"}]


def test_a_callback_with_the_wrong_state_is_refused_before_any_exchange(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    def must_not_be_called(*args):
        raise AssertionError("the code was exchanged although the state was wrong")

    monkeypatch.setattr(auth, "exchange_code", must_not_be_called)
    for forged in ("forged-state", "%C3%A9"):  # the second is not plain ASCII
        start_sign_in(client)
        response = client.get(f"/auth/callback?code=x&state={forged}", follow_redirects=False)
        assert problem(response) == "expired"


def test_a_callback_without_a_started_sign_in_is_refused(client: TestClient):
    response = client.get("/auth/callback?code=x&state=y", follow_redirects=False)
    assert problem(response) == "expired"


def test_a_callback_cannot_be_replayed(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
):
    add_teams(db)
    response, params, _ = sign_in(client, monkeypatch)
    assert response.status_code == 303
    replay = client.get(
        f"/auth/callback?code=one-time-code&state={params['state']}", follow_redirects=False
    )
    assert problem(replay) == "expired"


def test_a_failed_callback_cannot_be_retried_with_the_same_state(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
):
    """Each sign-in attempt is single-use, even when it fails halfway."""
    add_teams(db)
    response, params, _ = sign_in(client, monkeypatch, email="eve@example.com", sub="subject-eve")
    assert problem(response) == "not-invited"
    retry = client.get(
        f"/auth/callback?code=another-code&state={params['state']}", follow_redirects=False
    )
    assert problem(retry) == "expired"


def test_an_expired_sign_in_attempt_is_refused(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
):
    add_teams(db)
    monkeypatch.setattr(auth, "LOGIN_WINDOW_SECONDS", -1)  # every attempt is already too old
    response, _, _ = sign_in(client, monkeypatch)
    assert problem(response) == "expired"


def test_an_uninvited_person_is_refused_and_stays_signed_out(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
):
    add_teams(db)
    response, _, _ = sign_in(client, monkeypatch, email="eve@example.com", sub="subject-eve")
    assert problem(response) == "not-invited"
    assert client.get("/api/me").status_code == 401
    # The platform team can see who was refused; the address bar does not say it.
    assert "eve@example.com" in caplog.text
    assert "eve" not in response.headers["location"]


def test_a_token_that_fails_a_check_sends_the_browser_back(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
):
    add_teams(db)
    response, _, _ = sign_in(client, monkeypatch, iss="http://attacker.test")
    assert problem(response) == "refused"
    assert client.get("/api/me").status_code == 401


@pytest.mark.parametrize(
    "reported, shown",
    [("access_denied", "cancelled"), ("server_error", "refused"), ("//evil.test/x", "refused")],
)
def test_an_error_from_the_provider_never_reaches_the_address_bar(
    client: TestClient, reported: str, shown: str
):
    response = client.get("/auth/callback", params={"error": reported}, follow_redirects=False)
    assert problem(response) == shown


def test_a_provider_that_is_down_is_reported_as_such(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
):
    def down(*args, **kwargs):
        raise httpx2.ConnectError("connection refused")

    params, _ = start_sign_in(client)
    monkeypatch.setattr(auth, "exchange_code", down)
    response = client.get(f"/auth/callback?code=x&state={params['state']}", follow_redirects=False)
    assert problem(response) == "unavailable"

    monkeypatch.setattr(auth, "get_provider", down)
    assert problem(client.get("/auth/login", follow_redirects=False)) == "unavailable"
    errors = [record for record in caplog.records if record.levelno == logging.ERROR]
    assert len(errors) == 2


def test_localhost_continues_under_the_name_the_provider_sends_people_back_to(client: TestClient):
    """Cookies for "localhost" and "127.0.0.1" are separate, so a sign-in started under one name
    and finished under the other would always look expired."""
    response = client.get("http://localhost:8000/auth/login", follow_redirects=False)
    assert response.headers["location"] == "http://127.0.0.1:8000/auth/login"
    assert "set-cookie" not in response.headers
    same = client.get("http://127.0.0.1:8000/auth/login", follow_redirects=False)
    assert same.headers["location"].startswith("http://idp.test/auth?")


def test_logout_ends_the_session(client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch):
    add_teams(db)
    sign_in(client, monkeypatch)
    assert client.get("/api/me").status_code == 200
    assert client.post("/auth/logout").status_code == 204
    assert client.get("/api/me").status_code == 401


def test_me_requires_sign_in(client: TestClient):
    assert client.get("/api/me").status_code == 401


def test_a_forged_session_cookie_is_ignored(client: TestClient, db: Session):
    alice = invite(db, "alice@example.com")
    unsigned = base64.b64encode(json.dumps({"user_id": str(alice.id)}).encode()).decode()
    client.cookies.set("dockyard_session", unsigned)
    assert client.get("/api/me").status_code == 401


def test_the_app_refuses_to_start_with_a_weak_session_secret(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DOCKYARD_SESSION_SECRET", "too-short")
    get_settings.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="DOCKYARD_SESSION_SECRET"):
            create_app()
    finally:
        get_settings.cache_clear()
