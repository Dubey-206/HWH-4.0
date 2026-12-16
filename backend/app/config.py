from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]
DEMO_DIR = REPO_ROOT / "demo"
SEED_DATA_DIR = DEMO_DIR / "seed_data"


class Settings(BaseSettings):
    """Application settings loaded from the repository .env file and process env."""

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    hindsight_api_key: str = Field(default="", alias="HINDSIGHT_API_KEY")
    hindsight_base_url: str = Field(
        default="https://api.hindsight.vectorize.io",
        alias="HINDSIGHT_BASE_URL",
    )
    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_model: str = Field(default="openai/gpt-oss-120b", alias="GROQ_MODEL")
    groq_fallback_model: str = Field(default="qwen/qwen3-32b", alias="GROQ_FALLBACK_MODEL")
    demo_mode: Literal["live", "cached"] = Field(default="cached", alias="DEMO_MODE")
    sqlite_path: Path = Field(default=REPO_ROOT / "backend" / "runbookdrift.db")

    @property
    def hindsight_configured(self) -> bool:
        key = self.hindsight_api_key.strip()
        return bool(key) and not key.startswith("hsk_your_")

    @property
    def groq_configured(self) -> bool:
        key = self.groq_api_key.strip()
        return bool(key) and not key.startswith("gsk_your_")


settings = Settings()

# Mutable runtime demo mode toggle so POST /demo/mode takes effect immediately.
_runtime_demo_mode: Literal["live", "cached"] = settings.demo_mode


def get_demo_mode() -> Literal["live", "cached"]:
    """Return the active demo execution mode ('live' or 'cached')."""
    return _runtime_demo_mode


def set_demo_mode(mode: Literal["live", "cached"]) -> Literal["live", "cached"]:
    """Update the active runtime demo mode."""
    global _runtime_demo_mode
    _runtime_demo_mode = mode
    return _runtime_demo_mode


def get_llm_cache_path() -> Path:
    return DEMO_DIR / "llm_cache.json"


def get_snapshot_recalls_path() -> Path:
    return DEMO_DIR / "snapshot_recalls.json"


def get_live_feed_snapshot_path() -> Path:
    return DEMO_DIR / "live_feed_snapshot.json"
