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

    # Live Debug Intelligence security settings
    debug_ingest_token: str = Field(default="", alias="DEBUG_INGEST_TOKEN")
    debug_max_payload_bytes: int = Field(default=65536, ge=1024, le=1048576, alias="DEBUG_MAX_PAYLOAD_BYTES")
    debug_max_batch_size: int = Field(default=50, ge=1, le=500, alias="DEBUG_MAX_BATCH_SIZE")
    debug_max_upload_bytes: int = Field(default=524288, ge=1024, le=5242880, alias="DEBUG_MAX_UPLOAD_BYTES")
    debug_rate_limit_requests: int = Field(default=60, ge=1, le=10000, alias="DEBUG_RATE_LIMIT_REQUESTS")
    debug_rate_limit_window_seconds: int = Field(default=60, ge=1, le=3600, alias="DEBUG_RATE_LIMIT_WINDOW_SECONDS")
    debug_session_ttl_seconds: int = Field(default=3600, ge=60, le=86400, alias="DEBUG_SESSION_TTL_SECONDS")
    debug_auto_investigate_enabled: bool = Field(default=True, alias="DEBUG_AUTO_INVESTIGATE_ENABLED")
    debug_auto_investigate_cooldown_seconds: int = Field(
        default=120, ge=5, le=3600, alias="DEBUG_AUTO_INVESTIGATE_COOLDOWN_SECONDS"
    )
    debug_investigate_max_retries: int = Field(default=2, ge=0, le=5, alias="DEBUG_INVESTIGATE_MAX_RETRIES")
    debug_collector_stale_seconds: int = Field(default=45, ge=10, le=600, alias="DEBUG_COLLECTOR_STALE_SECONDS")

    @property
    def hindsight_configured(self) -> bool:
        key = self.hindsight_api_key.strip()
        return bool(key) and not key.startswith("hsk_your_")

    @property
    def groq_configured(self) -> bool:
        key = self.groq_api_key.strip()
        return bool(key) and not key.startswith("gsk_your_")

    @property
    def debug_token_configured(self) -> bool:
        tok = self.debug_ingest_token.strip()
        return bool(tok) and not tok.startswith("rbd_your_") and len(tok) >= 16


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


def require_configured_debug_token() -> str:
    """Return explicitly configured DEBUG_INGEST_TOKEN or fail closed.

    Operators must provision a strong (>=16 char) token in `.env`, e.g.:
      python -c "import secrets; print('DEBUG_INGEST_TOKEN=' + secrets.token_urlsafe(32))"
    Never exposes or generates unobservable fallback secrets over HTTP.
    """
    if not settings.debug_token_configured:
        raise RuntimeError(
            "DEBUG_INGEST_TOKEN is not configured (or uses placeholder value). "
            "Set a strong token (>=16 chars) in .env via: "
            "python -c \"import secrets; print(secrets.token_urlsafe(32))\""
        )
    return settings.debug_ingest_token.strip()
