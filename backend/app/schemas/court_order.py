from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CourtOrderRequest(BaseModel):
    """Input payload for generating a formal reply to a court order, notice, or FIR."""

    document_id: uuid.UUID | None = None
    order_text: str | None = Field(default=None, max_length=100_000)
    respondent_name: str | None = Field(default=None, max_length=200)
    respondent_cnic: str | None = Field(default=None, max_length=40)
    counsel_name: str | None = Field(default=None, max_length=200)
    additional_facts: str | None = Field(default=None, max_length=10_000)


class CourtOrderReplyResponse(BaseModel):
    """Serialized response for a generated court order reply."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID | None = None
    order_type: str
    applicable_procedure: str
    issuing_court: str | None = None
    case_number: str | None = None
    response_deadline: str | None = None
    extracted_metadata: dict[str, Any] | None = None
    retrieved_citations: list[dict[str, Any]] | None = None
    citation_warnings: list[str] | None = None
    verified: bool = False
    draft_reply_md: str
    disclaimer: str
    created_at: datetime | None = None
