from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class DocumentStatus(BaseModel):
    """Lightweight status view."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: str


class DocumentUploadResponse(BaseModel):
    """Returned after a successful upload."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    status: str
    storage_backend: str = "local"
    is_encrypted: bool = False


class DocumentListItem(BaseModel):
    """Summary item for list endpoints."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    original_filename: str
    file_size_bytes: int
    mime_type: str
    status: str
    page_count: int | None = None
    storage_backend: str = "local"
    is_encrypted: bool = False
    created_at: datetime
    updated_at: datetime


class DocumentDetail(BaseModel):
    """Full document view including related counts."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    original_filename: str
    file_size_bytes: int
    mime_type: str
    status: str
    page_count: int | None = None
    upload_ip: str | None = None
    storage_backend: str = "local"
    is_encrypted: bool = False
    created_at: datetime
    updated_at: datetime

    # Aggregated from relationships
    entities_count: int = 0
    chunks_count: int = 0
    failure_reason: str | None = None


class DocumentChunkSchema(BaseModel):
    """Individual chunk schema."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    chunk_index: int
    content: str
    section_type: str | None = None
    token_count: int
    parent_metadata: dict[str, Any] | None = None
    created_at: datetime


class LegalEntitySchema(BaseModel):
    """Extracted legal entity item schema."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    entity_type: str
    value: str
    confidence: float
    span_start: int | None = None
    span_end: int | None = None
    created_at: datetime
