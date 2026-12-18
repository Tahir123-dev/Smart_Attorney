from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class ExplainabilityReport(Base):
    """Module 4.6: XGBoost + SHAP outcome prediction and layman explainability report."""

    __tablename__ = "explainability_reports"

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
    predicted_probability: Mapped[float] = mapped_column(Float, nullable=False)
    risk_band: Mapped[str] = mapped_column(String(32), nullable=False)
    base_value: Mapped[float] = mapped_column(Float, nullable=False)
    feature_values: Mapped[dict] = mapped_column(JSONB, nullable=False)
    top_contributions: Mapped[list] = mapped_column(JSONB, nullable=False)
    all_contributions: Mapped[list] = mapped_column(JSONB, nullable=False)
    plain_english_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
