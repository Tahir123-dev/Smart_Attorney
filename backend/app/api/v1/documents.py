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
from app.core.security import get_request_user_id, get_scoped_owner_id, validate_file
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
from app.services.storage_service import storage_service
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


def _owner_filter(owner_id: str | None):
    """Return SQLAlchemy predicate restricting Document rows to owner_id when scoped."""
    if owner_id is None:
        return True
    return Document.owner_user_id == owner_id


async def _get_owned_document_or_404(
    db: AsyncSession, doc_uuid: uuid.UUID, owner_id: str | None
) -> Document:
    stmt = select(Document).where(Document.id == doc_uuid)
    if owner_id is not None:
        stmt = stmt.where(Document.owner_user_id == owner_id)
    result = await db.execute(stmt)
    doc = result.scalar_one_or_none()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found",
        )
    return doc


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
    """Accept a multipart file upload, validate, encrypt/persist (MinIO or local), and dispatch processing."""
    # Enforce user scoping when INTERNAL_API_KEY is active
    owner_id = get_scoped_owner_id(request) or get_request_user_id(request)

    # ── Extension check ──────────────────────────────────────────────
    original_name = file.filename or "unnamed"
    if not validate_file_extension(original_name, settings.allowed_extensions_list):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"File type not allowed. Accepted: {settings.ALLOWED_EXTENSIONS}",
        )

    # ── Magic-byte & size validation ─────────────────────────────────
    file_data = await validate_file(file, settings.max_file_size_bytes)

    # ── Determine MIME type ──────────────────────────────────────────
    ext = Path(original_name).suffix.lower()
    safe_name = f"{uuid.uuid4()}{ext}"
    mime_type = file.content_type or (
        "application/pdf" if ext == ".pdf" else
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )

    # ── Encrypt & store in MinIO/S3 (or encrypted local fallback) ────
    stored = await storage_service.save_document(safe_name, file_data, mime_type)

    # ── Create DB record ─────────────────────────────────────────────
    client_ip = request.client.host if request.client else None
    doc = Document(
        filename=safe_name,
        original_filename=original_name,
        file_size_bytes=len(file_data),
        mime_type=mime_type,
        status=DocumentStatus.PENDING,
        upload_ip=client_ip,
        owner_user_id=owner_id,
        storage_key=stored.storage_key,
        storage_backend=stored.storage_backend,
        is_encrypted=stored.is_encrypted,
    )
    db.add(doc)
    await db.commit()  # commit immediately before queuing Celery task to prevent race conditions
    await db.refresh(doc)

    logger.info(
        "document_uploaded",
        document_id=str(doc.id),
        owner_user_id=owner_id,
        original_filename=original_name,
        size_bytes=len(file_data),
        storage_backend=stored.storage_backend,
        is_encrypted=stored.is_encrypted,
    )

    # ── Dispatch Celery task ─────────────────────────────────────────
    try:
        celery_app.send_task("app.workers.tasks.process_document_task", args=[str(doc.id)])
    except Exception as exc:
        doc.status = DocumentStatus.FAILED
        doc.failure_reason = "The processing queue is unavailable. Please upload again later."
        await db.commit()
        raise HTTPException(status_code=503, detail=doc.failure_reason) from exc

    return DocumentUploadResponse(
        id=doc.id,
        filename=safe_name,
        status=doc.status.value,
        storage_backend=stored.storage_backend,
        is_encrypted=stored.is_encrypted,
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
    summary="List documents owned by the caller with pagination",
)
async def list_documents(
    request: Request,
    limit: int = 20,
    offset: int = 0,
    page: int | None = None,
    db: AsyncSession = Depends(get_db),
) -> list[DocumentListItem]:
    owner_id = get_scoped_owner_id(request)
    actual_offset = (page - 1) * limit if page is not None and page > 0 else offset
    stmt = select(Document)
    if owner_id is not None:
        stmt = stmt.where(Document.owner_user_id == owner_id)
    stmt = stmt.order_by(Document.created_at.desc()).limit(limit).offset(actual_offset)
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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> DocumentDetail:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)
    doc = await _get_owned_document_or_404(db, doc_uuid, owner_id)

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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> list[DocumentChunkSchema]:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)
    if owner_id is not None:
        await _get_owned_document_or_404(db, doc_uuid, owner_id)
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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> list[LegalEntitySchema]:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)
    if owner_id is not None:
        await _get_owned_document_or_404(db, doc_uuid, owner_id)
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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> DocumentStatusSchema:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)

    stmt = select(Document.id, Document.status).where(Document.id == doc_uuid)
    if owner_id is not None:
        stmt = stmt.where(Document.owner_user_id == owner_id)
    result = await db.execute(stmt)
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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AnalysisResponse:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)
    if owner_id is not None:
        await _get_owned_document_or_404(db, doc_uuid, owner_id)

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
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> None:
    owner_id = get_scoped_owner_id(request)
    doc_uuid = parse_uuid_or_400(document_id)
    doc = await _get_owned_document_or_404(db, doc_uuid, owner_id)

    doc.status = DocumentStatus.FAILED  # soft-delete marker
    await db.commit()
    logger.info("document_soft_deleted", document_id=str(doc_uuid), owner_user_id=owner_id)
