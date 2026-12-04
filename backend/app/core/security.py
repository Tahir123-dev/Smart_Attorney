from __future__ import annotations

import functools
import html
import io
import re
import time
import unicodedata
from collections import defaultdict
from collections.abc import Callable
from typing import Any

try:
    import pymupdf as fitz  # PyMuPDF modern import
except ImportError:
    try:
        import fitz  # PyMuPDF legacy import
    except ImportError:
        fitz = None

from fastapi import HTTPException, Request, UploadFile, status

# ── PDF / DOCX magic bytes ───────────────────────────────────────────────
_PDF_MAGIC = b"%PDF"
_DOCX_MAGIC = b"PK\x03\x04"

_MIME_MAGIC: dict[str, bytes] = {
    "application/pdf": _PDF_MAGIC,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": _DOCX_MAGIC,
}


async def validate_file(file: UploadFile, max_bytes: int) -> bytes:
    """Read file, validate size, magic bytes, and reject encrypted PDFs.

    Returns the raw bytes on success; raises *HTTPException* on failure.
    """
    data = await file.read()

    # ── Size check ───────────────────────────────────────────────────
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size ({max_bytes} bytes).",
        )

    # ── Magic-byte check ─────────────────────────────────────────────
    content_type = file.content_type or ""
    if content_type in _MIME_MAGIC:
        expected = _MIME_MAGIC[content_type]
        if not data[:len(expected)] == expected:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="File content does not match its declared MIME type.",
            )
    else:
        # Fallback: accept PDF or DOCX by sniffing
        if not (data[:4] == _PDF_MAGIC or data[:4] == _DOCX_MAGIC):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Only PDF and DOCX files are accepted.",
            )

    # ── Encrypted-PDF check ──────────────────────────────────────────
    if fitz is not None and data[:4] == _PDF_MAGIC:
        try:
            doc = fitz.open(stream=data, filetype="pdf")
            if doc.is_encrypted:
                doc.close()
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Encrypted PDF files are not supported.",
                )
            doc.close()
        except fitz.FileDataError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Could not parse the PDF — file may be corrupted.",
            )

    return data


# ── Filename sanitisation ────────────────────────────────────────────────

_UNSAFE_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def sanitize_filename(name: str) -> str:
    """Return a filesystem-safe version of *name*."""
    name = unicodedata.normalize("NFKD", name)
    name = _UNSAFE_CHARS.sub("_", name)
    name = name.strip(". ")
    return name or "unnamed"


# ── Prompt-injection sanitisation ────────────────────────────────────────

def sanitize_user_text(text: str, tag: str = "user_input") -> str:
    """Wrap *text* in XML tags to isolate it from system prompts."""
    escaped = html.escape(text, quote=True)
    return f"<{tag}>{escaped}</{tag}>"


# ── Simple in-memory sliding-window rate limiter ─────────────────────────

_buckets: dict[str, list[float]] = defaultdict(list)


def rate_limit(
    max_calls: int = 30,
    window_seconds: float = 60.0,
    key_func: Callable[[Request], str] | None = None,
) -> Callable:
    """Decorator that applies a sliding-window rate limit per client IP."""

    def _default_key(request: Request) -> str:
        return request.client.host if request.client else "unknown"

    resolve_key = key_func or _default_key

    def decorator(func: Callable) -> Callable:
        @functools.wraps(func)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            # Find the Request object in args/kwargs
            request: Request | None = kwargs.get("request")
            if request is None:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            if request is None:
                return await func(*args, **kwargs)

            key = resolve_key(request)
            now = time.monotonic()
            bucket = _buckets[key]

            # Prune expired entries
            cutoff = now - window_seconds
            _buckets[key] = bucket = [t for t in bucket if t > cutoff]

            if len(bucket) >= max_calls:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please try again later.",
                )

            bucket.append(now)
            return await func(*args, **kwargs)

        return wrapper

    return decorator
