from __future__ import annotations

import os
from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator

import structlog
from fastapi import FastAPI
from sqlalchemy import text

from app.config import settings
from app.core.middleware import (
    RequestLoggingMiddleware,
    RequestSizeLimitMiddleware,
    setup_cors,
)
from app.database import Base, async_session_factory, engine
import app.models  # noqa: F401
from app.services.corpus_seeder import ensure_corpus_seeded

logger = structlog.get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application startup / shutdown lifecycle."""
    # Startup
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    logger.info("startup", upload_dir=settings.UPLOAD_DIR)

    # Automatically provision database tables and seed corpus if empty
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            # Idempotent schema upgrades for existing PostgreSQL volumes
            for ddl in (
                "ALTER TABLE documents ADD COLUMN IF NOT EXISTS owner_user_id VARCHAR(128)",
                "ALTER TABLE documents ADD COLUMN IF NOT EXISTS failure_reason VARCHAR(300)",
                "ALTER TABLE documents ADD COLUMN IF NOT EXISTS storage_key VARCHAR(500)",
                "ALTER TABLE documents ADD COLUMN IF NOT EXISTS storage_backend VARCHAR(32) NOT NULL DEFAULT 'local'",
                "ALTER TABLE documents ADD COLUMN IF NOT EXISTS is_encrypted BOOLEAN NOT NULL DEFAULT FALSE",
                "CREATE INDEX IF NOT EXISTS ix_documents_owner_user_id ON documents (owner_user_id)",
                "ALTER TABLE court_order_replies ADD COLUMN IF NOT EXISTS owner_user_id VARCHAR(128)",
                "CREATE INDEX IF NOT EXISTS ix_court_order_replies_owner_user_id ON court_order_replies (owner_user_id)",
                "ALTER TABLE explainability_reports ADD COLUMN IF NOT EXISTS owner_user_id VARCHAR(128)",
                "CREATE INDEX IF NOT EXISTS ix_explainability_reports_owner_user_id ON explainability_reports (owner_user_id)",
            ):
                await conn.execute(text(ddl))
        logger.info("database_tables_verified")
        async with async_session_factory() as session:
            await ensure_corpus_seeded(session)
    except Exception as exc:
        logger.warning("database_initialization_deferred", error=str(exc))

    yield
    # Shutdown
    logger.info("shutdown")


def create_app() -> FastAPI:
    """FastAPI application factory."""
    app = FastAPI(
        title="Smart Attorney API",
        description="Legal AI backend — document analysis, NER, and corpus search.",
        version="0.1.0",
        lifespan=lifespan,
    )

    # ── Middleware (order matters: outermost first) ───────────────────
    setup_cors(app)
    app.add_middleware(RequestSizeLimitMiddleware)
    app.add_middleware(RequestLoggingMiddleware)

    # ── Routers ──────────────────────────────────────────────────────
    from app.api.v1.router import api_router  # noqa: E402

    app.include_router(api_router, prefix="/api/v1")

    # ── Health check ─────────────────────────────────────────────────
    @app.get("/health", tags=["health"])
    async def health_check() -> dict[str, str]:
        return {"status": "ok"}

    return app
