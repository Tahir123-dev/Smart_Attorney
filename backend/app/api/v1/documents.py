from __future__ import annotations

import os
import uuid
from pathlib import Path

import aiofiles
import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.security import validate_file
from app.database import get_db
from app.models.analysis import AnalysisResult
from app.models.chunk import DocumentChunk
from app.models.document import Document, DocumentStatus
from app.models.legal_entity import LegalEntity
from app.schemas.analysis import AnalysisResponse
from app.schemas.document import (
    DocumentChunkSchema,
    DocumentDetail,
    DocumentListItem,
    DocumentStatus as DocumentStatusSchema,
    DocumentUploadResponse,
    LegalEntitySchema,
)
from app.utils.validators import validate_file_extension, validate_uuid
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


# ── POST /documents/upload ───────────────────────────────────────────────


@router.post(
    "/upload",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a legal document for processing",
)
async def upload_document(
    file: UploadFile,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> DocumentUploadResponse:
    """Accept a multipart file upload, validate, persist, and dispatch processing."""

    # ── Extension check ──────────────────────────────────────────────
    original_name = file.filename or "unnamed"
    if not validate_file_extension(original_name, settings.allowed_extensions_list):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"File type not allowed. Accepted: {settings.ALLOWED_EXTENSIONS}",
        )

    # ── Magic-byte & size validation ─────────────────────────────────
    file_data = await validate_file(file, settings.max_file_size_bytes)

    # ── Persist to disk with UUID filename ───────────────────────────
    ext = Path(original_name).suffix.lower()
    safe_name = f"{uuid.uuid4()}{ext}"
    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    dest = upload_dir / safe_name

    async with aiofiles.open(dest, "wb") as f:
        await f.write(file_data)

    # ── Determine MIME type ──────────────────────────────────────────
    mime_type = file.content_type or (
        "application/pdf" if ext == ".pdf" else
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )

    # ── Create DB record ─────────────────────────────────────────────
    client_ip = request.client.host if request.client else None
    doc = Document(
        filename=safe_name,
        original_filename=original_name,
        file_size_bytes=len(file_data),
        mime_type=mime_type,
        status=DocumentStatus.PENDING,
        upload_ip=client_ip,
    )
    db.add(doc)
    await db.commit()  # commit immediately before queuing Celery task to prevent race conditions
    await db.refresh(doc)

    logger.info(
        "document_uploaded",
        document_id=str(doc.id),
        original_filename=original_name,
        size_bytes=len(file_data),
    )

    # ── Dispatch Celery task ─────────────────────────────────────────
    celery_app.send_task(
        "app.workers.tasks.process_document_task",
        args=[str(doc.id)],
    )

    return DocumentUploadResponse(
        id=doc.id,
        filename=safe_name,
        status=doc.status.value,
    )


# ── GET /documents/ ──────────────────────────────────────────────────────


@router.get(
    "",
    response_model=list[DocumentListItem],
    include_in_schema=False,
)
@router.get(
    "/",
    response_model=list[DocumentListItem],
    summary="List all documents with pagination",
)
async def list_documents(
    limit: int = 20,
    offset: int = 0,
    page: int | None = None,
    db: AsyncSession = Depends(get_db),
) -> list[DocumentListItem]:
    actual_offset = (page - 1) * limit if page is not None and page > 0 else offset
    stmt = (
        select(Document)
        .order_by(Document.created_at.desc())
        .limit(limit)
        .offset(actual_offset)
    )
    result = await db.execute(stmt)
    documents = result.scalars().all()
    return [DocumentListItem.model_validate(d) for d in documents]


# ── GET /documents/{document_id} ─────────────────────────────────────────


@router.get(
    "/{document_id}",
    response_model=DocumentDetail,
    summary="Get document detail including entity and chunk counts",
)
async def get_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
) -> DocumentDetail:
    doc_uuid = parse_uuid_or_400(document_id)

    result = await db.execute(select(Document).where(Document.id == doc_uuid))
    doc = result.scalar_one_or_none()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found",
        )

    # Aggregate counts
    chunks_count_result = await db.execute(
        select(func.count()).where(DocumentChunk.document_id == doc_uuid)
    )
    entities_count_result = await db.execute(
        select(func.count()).where(LegalEntity.document_id == doc_uuid)
    )

    detail = DocumentDetail.model_validate(doc)
    detail.chunks_count = chunks_count_result.scalar() or 0
    detail.entities_count = entities_count_result.scalar() or 0
    return detail


# ── GET /documents/{document_id}/chunks ──────────────────────────────────


@router.get(
    "/{document_id}/chunks",
    response_model=list[DocumentChunkSchema],
    summary="Get all chunks for a document",
)
async def get_document_chunks(
    document_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[DocumentChunkSchema]:
    doc_uuid = parse_uuid_or_400(document_id)
    stmt = select(DocumentChunk).where(DocumentChunk.document_id == doc_uuid).order_by(DocumentChunk.chunk_index)
    result = await db.execute(stmt)
    chunks = result.scalars().all()
    return [DocumentChunkSchema.model_validate(c) for c in chunks]


# ── GET /documents/{document_id}/entities ────────────────────────────────


@router.get(
    "/{document_id}/entities",
    response_model=list[LegalEntitySchema],
    summary="Get all extracted legal entities for a document",
)
async def get_document_entities(
    document_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[LegalEntitySchema]:
    doc_uuid = parse_uuid_or_400(document_id)
    stmt = select(LegalEntity).where(LegalEntity.document_id == doc_uuid).order_by(LegalEntity.created_at)
    result = await db.execute(stmt)
    entities = result.scalars().all()
    return [
        LegalEntitySchema(
            id=e.id,
            document_id=e.document_id,
            entity_type=e.entity_type.value if hasattr(e.entity_type, "value") else str(e.entity_type),
            value=e.value,
            confidence=e.confidence,
            span_start=e.span_start,
            span_end=e.span_end,
            created_at=e.created_at,
        )
        for e in entities
    ]


# ── GET /documents/{document_id}/status ──────────────────────────────────


@router.get(
    "/{document_id}/status",
    response_model=DocumentStatusSchema,
    summary="Get document processing status",
)
async def get_document_status(
    document_id: str,
    db: AsyncSession = Depends(get_db),
) -> DocumentStatusSchema:
    doc_uuid = parse_uuid_or_400(document_id)

    result = await db.execute(
        select(Document.id, Document.status).where(Document.id == doc_uuid)
    )
    row = result.one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found",
        )

    return DocumentStatusSchema(id=row.id, status=row.status.value)


# ── GET /documents/{document_id}/analysis ────────────────────────────────


@router.get(
    "/{document_id}/analysis",
    response_model=AnalysisResponse,
    summary="Get the latest analysis report for a document",
)
async def get_document_analysis(
    document_id: str,
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    doc_uuid = parse_uuid_or_400(document_id)

    stmt = (
        select(AnalysisResult)
        .where(AnalysisResult.document_id == doc_uuid)
        .order_by(AnalysisResult.created_at.desc())
        .limit(1)
    )
    result = await db.execute(stmt)
    analysis = result.scalar_one_or_none()
    if analysis is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No analysis report found for this document",
        )

    return AnalysisResponse.model_validate(analysis)


# ── DELETE /documents/{document_id} ──────────────────────────────────────


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft-delete a document",
)
async def delete_document(
    document_id: str,
    db: AsyncSession = Depends(get_db),
) -> None:
    doc_uuid = parse_uuid_or_400(document_id)

    result = await db.execute(select(Document).where(Document.id == doc_uuid))
    doc = result.scalar_one_or_none()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found",
        )

    doc.status = DocumentStatus.FAILED  # soft-delete marker
    logger.info("document_soft_deleted", document_id=str(doc_uuid))
