from __future__ import annotations

import time
from collections.abc import Callable

import structlog
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings

logger = structlog.get_logger(__name__)


# ── CORS ─────────────────────────────────────────────────────────────────

def setup_cors(app: FastAPI) -> None:
    """Attach CORS middleware with permissive dev defaults."""
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


# ── Request logging ──────────────────────────────────────────────────────

class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """Log every request with method, path, status code, and duration."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        start = time.perf_counter()
        response: Response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000

        logger.info(
            "http_request",
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=round(elapsed_ms, 2),
            client=request.client.host if request.client else None,
        )
        return response


# ── Request size limit ───────────────────────────────────────────────────

class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """Reject requests whose Content-Length exceeds the configured max."""

    def __init__(self, app: FastAPI, max_bytes: int | None = None) -> None:
        super().__init__(app)
        self.max_bytes = max_bytes or settings.max_file_size_bytes

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        content_length = request.headers.get("content-length")
        # The file limit is enforced on the file itself in validate_file.
        # Leave room for multipart boundaries and headers at exactly 50 MiB.
        multipart = request.headers.get("content-type", "").lower().startswith("multipart/form-data")
        limit = self.max_bytes + (64 * 1024 if multipart else 0)
        if content_length and int(content_length) > limit:
            return Response(
                content="Request body too large",
                status_code=413,
            )
        return await call_next(request)
