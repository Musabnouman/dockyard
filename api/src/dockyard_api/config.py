"""Settings, read from environment variables that start with DOCKYARD_.

The same image runs on a laptop and in the cluster; only the environment changes.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOCKYARD_")

    environment: str = "dev"


@lru_cache
def get_settings() -> Settings:
    """Read the settings once and reuse them for every request."""
    return Settings()
