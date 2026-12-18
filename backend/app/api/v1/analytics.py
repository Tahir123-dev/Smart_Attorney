from __future__ import annotations

import uuid

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_request_user_id, get_scoped_owner_id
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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> ExplainabilityResponse:
    """Module 4.6: Run XGBoost + SHAP TreeExplainer over a document or case summary."""
    owner_id = get_scoped_owner_id(request)
    record_owner_id = owner_id or get_request_user_id(request)
    text = (body.case_summary or "").strip()
    chunk_count = 0
    doc_uuid = body.document_id

    if doc_uuid is not None:
        doc_stmt = select(Document).where(Document.id == doc_uuid)
        if owner_id is not None:
            doc_stmt = doc_stmt.where(Document.owner_user_id == owner_id)
        doc_res = await db.execute(doc_stmt)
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
        owner_user_id=record_owner_id,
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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AnalyticsSummaryResponse:
    owner_id = get_scoped_owner_id(request)

    doc_count_stmt = select(func.count(Document.id))
    analyzed_stmt = select(func.count(Document.id)).where(Document.status == DocumentStatus.ANALYZED)
    reply_count_stmt = select(func.count(CourtOrderReply.id))
    report_count_stmt = select(func.count(ExplainabilityReport.id))
    avg_prob_stmt = select(func.avg(ExplainabilityReport.predicted_probability))
    recent_stmt = select(ExplainabilityReport)

    if owner_id is not None:
        doc_count_stmt = doc_count_stmt.where(Document.owner_user_id == owner_id)
        analyzed_stmt = analyzed_stmt.where(Document.owner_user_id == owner_id)
        reply_count_stmt = reply_count_stmt.where(CourtOrderReply.owner_user_id == owner_id)
        report_count_stmt = report_count_stmt.where(ExplainabilityReport.owner_user_id == owner_id)
        avg_prob_stmt = avg_prob_stmt.where(ExplainabilityReport.owner_user_id == owner_id)
        recent_stmt = recent_stmt.where(ExplainabilityReport.owner_user_id == owner_id)

    total_docs = (await db.execute(doc_count_stmt)).scalar() or 0
    analyzed_docs = (await db.execute(analyzed_stmt)).scalar() or 0
    total_corpus = (await db.execute(select(func.count(LegalCorpusChunk.id)))).scalar() or 0
    total_replies = (await db.execute(reply_count_stmt)).scalar() or 0
    total_reports = (await db.execute(report_count_stmt)).scalar() or 0
    avg_prob = (await db.execute(avg_prob_stmt)).scalar()

    jur_rows = (
        await db.execute(
            select(LegalCorpusChunk.jurisdiction, func.count(LegalCorpusChunk.id)).group_by(
                LegalCorpusChunk.jurisdiction
            )
        )
    ).all()
    jurisdiction_breakdown = {str(j): int(c) for j, c in jur_rows}

    recent_res = await db.execute(
        recent_stmt.order_by(ExplainabilityReport.created_at.desc()).limit(5)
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
    request: Request,
    limit: int = 20,
    db: AsyncSession = Depends(get_db),
) -> list[ExplainabilityResponse]:
    owner_id = get_scoped_owner_id(request)
    stmt = select(ExplainabilityReport)
    if owner_id is not None:
        stmt = stmt.where(ExplainabilityReport.owner_user_id == owner_id)
    res = await db.execute(stmt.order_by(ExplainabilityReport.created_at.desc()).limit(limit))
    return [ExplainabilityResponse.model_validate(r) for r in res.scalars().all()]


@router.get(
    "/{report_id}",
    response_model=ExplainabilityResponse,
    summary="Get a SHAP explainability report by ID",
)
async def get_explainability_report(
    report_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> ExplainabilityResponse:
    owner_id = get_scoped_owner_id(request)
    rid = _parse_uuid_or_400(report_id)
    stmt = select(ExplainabilityReport).where(ExplainabilityReport.id == rid)
    if owner_id is not None:
        stmt = stmt.where(ExplainabilityReport.owner_user_id == owner_id)
    res = await db.execute(stmt)
    record = res.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Explainability report not found")
    return ExplainabilityResponse.model_validate(record)
