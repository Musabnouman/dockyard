"""Settings, read from environment variables that start with DOCKYARD_ (or from api/.env).

The same image runs on a laptop and in the cluster; only the environment changes.
"""

from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOCKYARD_", env_file=".env", extra="ignore")

    environment: str = "dev"
    # SecretStr keeps the password out of logs and error pages: it prints as '**********'.
    database_url: SecretStr = SecretStr("postgresql+psycopg://dockyard@127.0.0.1:15432/dockyard")


@lru_cache
def get_settings() -> Settings:
    """Read the settings once and reuse them for every request."""
    return Settings()
