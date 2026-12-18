from __future__ import annotations

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── Database & infrastructure ────────────────────────────────────────
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/smart_attorney"
    REDIS_URL: str = "redis://localhost:6379/0"
    SECRET_KEY: str = "change-me-in-production"
    INTERNAL_API_KEY: str = ""

    # ── External API keys ────────────────────────────────────────────────
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    AI_API_KEY: str = ""
    AI_BASE_URL: str = ""
    AI_CHAT_MODEL: str = ""
    COHERE_API_KEY: str = ""

    # ── File uploads & encrypted object storage (MinIO / AWS S3) ─────────
    UPLOAD_DIR: str = "./uploads"
    MAX_FILE_SIZE_MB: int = 50
    ALLOWED_EXTENSIONS: str = ".pdf,.docx"
    MINIO_ENDPOINT: str = ""
    MINIO_ACCESS_KEY: str = ""
    MINIO_SECRET_KEY: str = ""
    MINIO_BUCKET: str = "smart-attorney-docs"
    MINIO_REGION: str = "us-east-1"
    STORAGE_ENCRYPTION_KEY: str = ""

    # ── Chunking & embeddings ────────────────────────────────────────────
    CHUNK_SIZE: int = 512
    CHUNK_OVERLAP: int = 64
    EMBEDDING_MODEL: str = "text-embedding-3-small"
    EMBEDDING_DIMENSIONS: int = 1536

    @model_validator(mode="after")
    def _normalize_ai_provider(self) -> "Settings":
        if not self.OPENAI_API_KEY:
            self.OPENAI_API_KEY = self.AI_API_KEY or self.GEMINI_API_KEY
        is_gemini = (
            bool(self.GEMINI_API_KEY)
            or self.OPENAI_API_KEY.startswith("AIza")
            or self.OPENAI_API_KEY.startswith("AQ.")
            or "generativelanguage.googleapis.com" in self.AI_BASE_URL
        )
        if is_gemini:
            if not self.AI_BASE_URL or "127.0.0.1" in self.AI_BASE_URL or "localhost" in self.AI_BASE_URL:
                self.AI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
            if not self.AI_CHAT_MODEL or self.AI_CHAT_MODEL in ("auto", "gemini-2.5-flash"):
                self.AI_CHAT_MODEL = "gemini-3.5-flash-lite"
            if self.EMBEDDING_MODEL == "text-embedding-3-small":
                self.EMBEDDING_MODEL = "gemini-embedding-001"
        else:
            if not self.AI_CHAT_MODEL or self.AI_CHAT_MODEL == "auto":
                self.AI_CHAT_MODEL = "gpt-4o-mini"
        return self

    @property
    def effective_api_base(self) -> str | None:
        base = self.AI_BASE_URL.strip()
        return base if base else None

    @property
    def allowed_extensions_list(self) -> list[str]:
        return [ext.strip().lower() for ext in self.ALLOWED_EXTENSIONS.split(",")]

    @property
    def max_file_size_bytes(self) -> int:
        return self.MAX_FILE_SIZE_MB * 1024 * 1024


settings = Settings()
