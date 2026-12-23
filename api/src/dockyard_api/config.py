"""Settings, read from environment variables that start with DOCKYARD_ (or from api/.env).

The same image runs on a laptop and in the cluster; only the environment changes.
"""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOCKYARD_", env_file=".env", extra="ignore")

    environment: str = "dev"
    # SecretStr keeps passwords out of logs and error pages: it prints as '**********'.
    database_url: SecretStr = SecretStr("postgresql+psycopg://dockyard@127.0.0.1:15432/dockyard")

    # Sign-in (OpenID Connect). The issuer is the address the browser uses. If the API itself
    # must reach the provider another way (from inside the cluster, say), set internal_url.
    oidc_issuer: str = "http://localhost:8080/dex"
    oidc_internal_url: str | None = None
    oidc_client_id: str = "dockyard"
    oidc_client_secret: SecretStr = SecretStr("")

    # Where the browser reaches this API; the sign-in callback address is built from it.
    public_url: str = "http://127.0.0.1:8000"
    # Where the browser goes after signing in. A fixed setting, never taken from the request,
    # so the sign-in flow cannot be abused to redirect people to another site.
    after_login_url: str = "/"
    # The built web UI (web/dist). Not set: the API runs without pages.
    web_dir: Path | None = None

    # Signs the session cookie. Changing it signs everyone out.
    session_secret: SecretStr = SecretStr("")
    session_max_age_seconds: int = 8 * 60 * 60
    # Send the session cookie over HTTPS only. Must be true anywhere outside a laptop.
    cookie_secure: bool = False


@lru_cache
def get_settings() -> Settings:
    """Read the settings once and reuse them for every request."""
    return Settings()
