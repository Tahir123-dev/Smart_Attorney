from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class CourtOrderReply(Base):
    """Module 4.5: Generated legal draft reply to a court order, notice, or FIR."""

    __tablename__ = "court_order_replies"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    owner_user_id: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    order_type: Mapped[str] = mapped_column(String(64), nullable=False)
    applicable_procedure: Mapped[str] = mapped_column(String(255), nullable=False)
    issuing_court: Mapped[str | None] = mapped_column(String(255), nullable=True)
    case_number: Mapped[str | None] = mapped_column(String(128), nullable=True)
    response_deadline: Mapped[str | None] = mapped_column(String(128), nullable=True)
    extracted_metadata: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    retrieved_citations: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    citation_warnings: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    draft_reply_md: Mapped[str] = mapped_column(Text, nullable=False)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
