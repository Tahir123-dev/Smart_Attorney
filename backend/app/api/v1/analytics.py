from __future__ import annotations

import uuid

import structlog
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.chunk import DocumentChunk
from app.models.corpus import LegalCorpusChunk
from app.models.court_order import CourtOrderReply
from app.models.document import Document, DocumentStatus
from app.models.explainability import ExplainabilityReport
from app.schemas.explainability import (
    AnalyticsSummaryResponse,
    ExplainabilityRequest,
    ExplainabilityResponse,
)
from app.services.explainability_service import ExplainabilityService
from app.services.rag_pipeline import RAGPipeline
from app.utils.validators import validate_uuid

logger = structlog.get_logger(__name__)

router = APIRouter()


def _parse_uuid_or_400(value: str) -> uuid.UUID:
    try:
        return validate_uuid(value)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid UUID: '{value}'",
        )


@router.post(
    "/explain",
    response_model=ExplainabilityResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Compute XGBoost outcome probability and SHAP explanations",
)
async def explain_case_outcome(
    body: ExplainabilityRequest,
    db: AsyncSession = Depends(get_db),
) -> ExplainabilityResponse:
    """Module 4.6: Run XGBoost + SHAP TreeExplainer over a document or case summary."""
    text = (body.case_summary or "").strip()
    chunk_count = 0
    doc_uuid = body.document_id

    if doc_uuid is not None:
        doc_res = await db.execute(select(Document).where(Document.id == doc_uuid))
        doc = doc_res.scalar_one_or_none()
        if doc is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

        chunk_res = await db.execute(
            select(DocumentChunk)
            .where(DocumentChunk.document_id == doc_uuid)
            .order_by(DocumentChunk.chunk_index)
        )
        chunks = chunk_res.scalars().all()
        chunk_count = len(chunks)
        if not text:
            text = "\n\n".join(c.content for c in chunks).strip() or doc.original_filename

    if not text and body.features is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide document_id, case_summary, or feature values.",
        )

    overrides = body.features.model_dump() if body.features is not None else None
    service = ExplainabilityService(rag_pipeline=RAGPipeline(db_session=db))
    output = await service.explain_case(text=text, chunk_count=chunk_count, overrides=overrides)

    record = ExplainabilityReport(
        document_id=doc_uuid,
        predicted_probability=output.predicted_probability,
        risk_band=output.risk_band,
        base_value=output.base_value,
        feature_values=output.feature_values,
        top_contributions=output.top_contributions,
        all_contributions=output.all_contributions,
        plain_english_explanation=output.plain_english_explanation,
        disclaimer=output.disclaimer,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    logger.info(
        "explainability_report_created",
        report_id=str(record.id),
        probability=record.predicted_probability,
        risk_band=record.risk_band,
    )
    return ExplainabilityResponse.model_validate(record)


@router.get(
    "/summary",
    response_model=AnalyticsSummaryResponse,
    summary="Get aggregate legal intelligence & SHAP analytics summary",
)
async def get_analytics_summary(
    db: AsyncSession = Depends(get_db),
) -> AnalyticsSummaryResponse:
    total_docs = (await db.execute(select(func.count(Document.id)))).scalar() or 0
    analyzed_docs = (
        await db.execute(
            select(func.count(Document.id)).where(Document.status == DocumentStatus.ANALYZED)
        )
    ).scalar() or 0
    total_corpus = (await db.execute(select(func.count(LegalCorpusChunk.id)))).scalar() or 0
    total_replies = (await db.execute(select(func.count(CourtOrderReply.id)))).scalar() or 0
    total_reports = (await db.execute(select(func.count(ExplainabilityReport.id)))).scalar() or 0
    avg_prob = (
        await db.execute(select(func.avg(ExplainabilityReport.predicted_probability)))
    ).scalar()

    jur_rows = (
        await db.execute(
            select(LegalCorpusChunk.jurisdiction, func.count(LegalCorpusChunk.id)).group_by(
                LegalCorpusChunk.jurisdiction
            )
        )
    ).all()
    jurisdiction_breakdown = {str(j): int(c) for j, c in jur_rows}

    recent_res = await db.execute(
        select(ExplainabilityReport).order_by(ExplainabilityReport.created_at.desc()).limit(5)
    )
    recent_reports = [
        {
            "id": str(r.id),
            "document_id": str(r.document_id) if r.document_id else None,
            "predicted_probability": r.predicted_probability,
            "risk_band": r.risk_band,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in recent_res.scalars().all()
    ]

    return AnalyticsSummaryResponse(
        total_documents=int(total_docs),
        analyzed_documents=int(analyzed_docs),
        total_corpus_chunks=int(total_corpus),
        total_court_order_replies=int(total_replies),
        total_explainability_reports=int(total_reports),
        average_success_probability=round(float(avg_prob), 1) if avg_prob is not None else None,
        jurisdiction_breakdown=jurisdiction_breakdown,
        recent_reports=recent_reports,
    )


@router.get(
    "/",
    response_model=list[ExplainabilityResponse],
    summary="List recent SHAP explainability reports",
)
@router.get(
    "",
    response_model=list[ExplainabilityResponse],
    include_in_schema=False,
)
async def list_explainability_reports(
    limit: int = 20,
    db: AsyncSession = Depends(get_db),
) -> list[ExplainabilityResponse]:
    res = await db.execute(
        select(ExplainabilityReport).order_by(ExplainabilityReport.created_at.desc()).limit(limit)
    )
    return [ExplainabilityResponse.model_validate(r) for r in res.scalars().all()]


@router.get(
    "/{report_id}",
    response_model=ExplainabilityResponse,
    summary="Get a SHAP explainability report by ID",
)
async def get_explainability_report(
    report_id: str,
    db: AsyncSession = Depends(get_db),
) -> ExplainabilityResponse:
    rid = _parse_uuid_or_400(report_id)
    res = await db.execute(select(ExplainabilityReport).where(ExplainabilityReport.id == rid))
    record = res.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Explainability report not found")
    return ExplainabilityResponse.model_validate(record)
