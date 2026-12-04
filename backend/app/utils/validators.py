from __future__ import annotations

import uuid
from pathlib import Path


def validate_uuid(value: str) -> uuid.UUID:
    """Validate and parse a UUID string."""
    try:
        return uuid.UUID(str(value).strip())
    except (ValueError, AttributeError, TypeError) as exc:
        raise ValueError(f"Invalid UUID: '{value}'") from exc


def validate_file_extension(filename: str, allowed_extensions: list[str]) -> bool:
    """Check if the filename extension is in the allowed list."""
    if not filename:
        return False
    ext = Path(filename).suffix.lower()
    return ext in [e.lower() for e in allowed_extensions]


def validate_file_size(size_bytes: int, max_bytes: int) -> bool:
    """Validate that file size does not exceed the allowed threshold."""
    return 0 < size_bytes <= max_bytes
