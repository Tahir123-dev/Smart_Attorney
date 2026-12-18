from __future__ import annotations

import uuid

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_scoped_owner_id
from app.database import get_db
from app.models.analysis import AnalysisResult, AnalysisStatus
from app.models.document import Document, DocumentStatus
from app.schemas.analysis import (
    AnalysisRequest,
    AnalysisResponse,
    AnalysisStatus as AnalysisStatusSchema,
)
from app.utils.validators import validate_uuid
from app.workers.celery_app import celery_app

logger = structlog.get_logger(__name__)

router = APIRouter()


def parse_uuid_or_400(value: str) -> uuid.UUID:
    """Validate and parse a UUID, raising HTTP 400 instead of unhandled 500 on bad format."""
    try:
        return validate_uuid(value)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid UUID: '{value}'",
        )


# ── POST /analysis/ ─────────────────────────────────────────────────────


@router.post(
    "",
    response_model=AnalysisResponse,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
)
@router.post(
    "/",
    response_model=AnalysisResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Trigger analysis for a processed document",
)
async def create_analysis(
    body: AnalysisRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    """Verify document is owned by caller and EXTRACTED/ANALYZED, create AnalysisResult, dispatch task."""
    owner_id = get_scoped_owner_id(request)

    # ── Verify document exists and is ready ──────────────────────────
    stmt = select(Document).where(Document.id == body.document_id)
    if owner_id is not None:
        stmt = stmt.where(Document.owner_user_id == owner_id)
    result = await db.execute(stmt)
    doc = result.scalar_one_or_none()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found",
        )
    if doc.status not in (DocumentStatus.EXTRACTED, DocumentStatus.ANALYZED):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Document status is '{doc.status.value}'. "
                "Analysis requires status EXTRACTED or ANALYZED."
            ),
        )

    # ── Create analysis record ───────────────────────────────────────
    analysis = AnalysisResult(
        document_id=doc.id,
        status=AnalysisStatus.PENDING,
    )
    db.add(analysis)
    await db.commit()  # commit immediately before queuing task
    await db.refresh(analysis)

    logger.info(
        "analysis_created",
        analysis_id=str(analysis.id),
        document_id=str(doc.id),
    )

    # ── Dispatch Celery task ─────────────────────────────────────────
    celery_app.send_task(
        "app.workers.tasks.run_analysis_task",
        args=[str(analysis.id), str(doc.id)],
    )

    return AnalysisResponse.model_validate(analysis)


# ── GET /analysis/document/{document_id} ────────────────────────────────


@router.get(
    "/document/{document_id}",
    response_model=AnalysisResponse,
    summary="Get latest analysis for a document",
)
async def get_analysis_by_document(
    document_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)

    stmt = (
        select(AnalysisResult)
        .join(Document, AnalysisResult.document_id == Document.id)
        .where(AnalysisResult.document_id == doc_uuid)
    )
    if owner_id is not None:
        stmt = stmt.where(Document.owner_user_id == owner_id)
    stmt = stmt.order_by(AnalysisResult.created_at.desc()).limit(1)
    result = await db.execute(stmt)
    analysis = result.scalar_one_or_none()
    if analysis is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No analysis found for this document",
        )

    return AnalysisResponse.model_validate(analysis)


# ── GET /analysis/{analysis_id} ─────────────────────────────────────────


@router.get(
    "/{analysis_id}",
    response_model=AnalysisResponse,
    summary="Get full analysis result",
)
async def get_analysis(
    analysis_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    owner_id = get_scoped_owner_id(request)
    aid = parse_uuid_or_400(analysis_id)

    stmt = select(AnalysisResult).where(AnalysisResult.id == aid)
    if owner_id is not None:
        stmt = stmt.join(Document, AnalysisResult.document_id == Document.id).where(
            Document.owner_user_id == owner_id
        )
    result = await db.execute(stmt)
    analysis = result.scalar_one_or_none()
    if analysis is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis not found",
        )

    return AnalysisResponse.model_validate(analysis)


# ── GET /analysis/{analysis_id}/status ───────────────────────────────────


@router.get(
    "/{analysis_id}/status",
    response_model=AnalysisStatusSchema,
    summary="Get analysis status only",
)
async def get_analysis_status(
    analysis_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AnalysisStatusSchema:
    owner_id = get_scoped_owner_id(request)
    aid = parse_uuid_or_400(analysis_id)

    stmt = select(AnalysisResult.id, AnalysisResult.status).where(
        AnalysisResult.id == aid
    )
    if owner_id is not None:
        stmt = stmt.join(Document, AnalysisResult.document_id == Document.id).where(
            Document.owner_user_id == owner_id
        )
    result = await db.execute(stmt)
    row = result.one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis not found",
        )

    return AnalysisStatusSchema(id=row.id, status=row.status.value)
