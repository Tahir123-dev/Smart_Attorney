from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CaseFeatureInput(BaseModel):
    """Optional normalized [0..1] case feature overrides for what-if SHAP analysis."""

    statutory_alignment: float | None = Field(default=None, ge=0.0, le=1.0)
    precedent_support: float | None = Field(default=None, ge=0.0, le=1.0)
    documentary_evidence: float | None = Field(default=None, ge=0.0, le=1.0)
    procedural_compliance: float | None = Field(default=None, ge=0.0, le=1.0)
    limitation_timeliness: float | None = Field(default=None, ge=0.0, le=1.0)
    jurisdiction_clarity: float | None = Field(default=None, ge=0.0, le=1.0)
    financial_substantiation: float | None = Field(default=None, ge=0.0, le=1.0)
    interim_urgency: float | None = Field(default=None, ge=0.0, le=1.0)


class ExplainabilityRequest(BaseModel):
    """Request to explain a synthetic document score using SHAP."""

    document_id: uuid.UUID | None = None
    case_summary: str | None = Field(default=None, max_length=25_000)
    features: CaseFeatureInput | None = None


class ShapFeatureContribution(BaseModel):
    """Single feature contribution computed via exact TreeExplainer SHAP values."""

    feature: str
    label: str
    feature_value: float
    shap_value: float
    direction: str  # "positive" | "negative"
    impact_percent: float
    description: str


class ExplainabilityResponse(BaseModel):
    """Full XGBoost + SHAP explainability output."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID | None = None
    model_basis: str = "synthetic_demo"
    predicted_probability: float
    risk_band: str
    base_value: float
    feature_values: dict[str, float]
    top_contributions: list[ShapFeatureContribution]
    all_contributions: list[ShapFeatureContribution]
    plain_english_explanation: str
    disclaimer: str
    created_at: datetime | None = None


class AnalyticsSummaryResponse(BaseModel):
    """Aggregate legal intelligence pipeline metrics."""

    total_documents: int
    analyzed_documents: int
    total_corpus_chunks: int
    total_court_order_replies: int
    total_explainability_reports: int
    model_basis: str = "synthetic_demo"
    average_success_probability: float | None = Field(default=None, description="Legacy field for average demo points out of 100.")
    jurisdiction_breakdown: dict[str, int] = Field(default_factory=dict)
    recent_reports: list[dict[str, Any]] = Field(default_factory=list)
