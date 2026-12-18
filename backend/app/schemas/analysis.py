from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


# ── Legal entities ───────────────────────────────────────────────────────

class LegalEntitySchema(BaseModel):
    """Serialised representation of a recognized legal entity."""
    model_config = ConfigDict(from_attributes=True)

    entity_type: str
    value: str
    confidence: float


# ── Analysis ─────────────────────────────────────────────────────────────

class AnalysisRequest(BaseModel):
    """Payload to trigger a new analysis run."""
    document_id: uuid.UUID | None = None
    case_summary: str | None = Field(default=None, max_length=25_000)

    @model_validator(mode="after")
    def check_input(self) -> "AnalysisRequest":
        self.case_summary = (self.case_summary or "").strip() or None
        if bool(self.document_id) == bool(self.case_summary):
            raise ValueError("Provide either a document ID or a written case description.")
        return self


class AnalysisStatus(BaseModel):
    """Lightweight status view."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: str


class AnalysisResponse(BaseModel):
    """Full analysis result."""
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: uuid.UUID
    document_id: uuid.UUID | None = None
    status: str
    case_summary: str | None = None
    legal_report_md: str | None = None
    citations: list[dict] | None = None
    verified: bool = False
    agent_trace: dict | None = None
    retry_count: int = 0
    created_at: datetime | None = None
    completed_at: datetime | None = None


# ── Corpus search ────────────────────────────────────────────────────────

class SearchQuery(BaseModel):
    """Input for corpus search."""
    query: str
    jurisdiction: str | None = None
    doc_type: str | None = None
    top_k: int = 10
    filters: dict | None = None


class SearchResult(BaseModel):
    """Single hit from corpus search."""
    retrieval_mode: str | None = None
    model_config = ConfigDict(from_attributes=True)

    citation: str
    content: str
    score: float
    jurisdiction: str
    doc_type: str
    id: str | None = None
    title: str | None = None
    snippet: str | None = None
    relevance_score: float | None = None
