from __future__ import annotations

import uuid

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_request_user_id, get_scoped_owner_id
from app.services.storage_service import storage_service
from app.utils.text_processing import sanitize_text
from app.database import get_db
from app.models.analysis import AnalysisResult, AnalysisStatus
from app.models.chunk import DocumentChunk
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

    if body.case_summary:
        content = sanitize_text(body.case_summary).encode("utf-8")
        if not content:
            raise HTTPException(status_code=422, detail="Enter readable case facts.")
        filename = f"{uuid.uuid4()}.txt"
        stored = await storage_service.save_document(filename, content, "text/plain")
        doc = Document(
            id=uuid.uuid4(), filename=filename, original_filename=f"Written case {filename[:8]}",
            file_size_bytes=len(content), mime_type="text/plain", status=DocumentStatus.PENDING,
            owner_user_id=owner_id or get_request_user_id(request),
            storage_key=stored.storage_key, storage_backend=stored.storage_backend,
            is_encrypted=stored.is_encrypted,
        )
        db.add(doc)
    else:
        stmt = select(Document).where(Document.id == body.document_id)
        if owner_id is not None:
            stmt = stmt.where(Document.owner_user_id == owner_id)
        doc = (await db.execute(stmt)).scalar_one_or_none()
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found")
        if doc.status not in (DocumentStatus.EXTRACTED, DocumentStatus.ANALYZED):
            raise HTTPException(status_code=409, detail="Wait for successful document extraction.")
        first = await db.execute(select(DocumentChunk.id).where(DocumentChunk.document_id == doc.id).limit(1))
        if first.scalar_one_or_none() is None:
            raise HTTPException(status_code=422, detail="The document contains no readable text.")

    # ── Create analysis record ───────────────────────────────────────
    analysis = AnalysisResult(
        document_id=doc.id,
        status=AnalysisStatus.PENDING,
        verified=False,
        retry_count=0,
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
    try:
        celery_app.send_task(
            "app.workers.tasks.run_analysis_task",
            args=[str(analysis.id), str(doc.id), bool(body.case_summary)],
        )
    except Exception as exc:
        message = "The analysis queue is unavailable. Please try again later."
        analysis.status = AnalysisStatus.FAILED
        analysis.agent_trace = {"error": message}
        if body.case_summary:
            doc.status = DocumentStatus.FAILED
            doc.failure_reason = message
        await db.commit()
        raise HTTPException(status_code=503, detail=message) from exc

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
