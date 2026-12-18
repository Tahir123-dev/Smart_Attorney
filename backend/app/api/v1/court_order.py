from __future__ import annotations

import uuid

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_request_user_id, get_scoped_owner_id
from app.database import get_db
from app.models.chunk import DocumentChunk
from app.models.court_order import CourtOrderReply
from app.models.document import Document
from app.schemas.court_order import CourtOrderReplyResponse, CourtOrderRequest
from app.services.court_order_service import CourtOrderService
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
    "/generate",
    response_model=CourtOrderReplyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate a formal court order, notice, or FIR reply",
)
async def generate_court_order_reply(
    body: CourtOrderRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CourtOrderReplyResponse:
    """Module 4.5: Generate and verify a Pakistani court-formatted reply."""
    owner_id = get_scoped_owner_id(request)
    record_owner_id = owner_id or get_request_user_id(request)
    order_text = (body.order_text or "").strip()
    doc_uuid = body.document_id

    if doc_uuid is not None:
        doc_stmt = select(Document).where(Document.id == doc_uuid)
        if owner_id is not None:
            doc_stmt = doc_stmt.where(Document.owner_user_id == owner_id)
        doc_res = await db.execute(doc_stmt)
        doc = doc_res.scalar_one_or_none()
        if doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced document not found",
            )
        if not order_text:
            chunk_res = await db.execute(
                select(DocumentChunk)
                .where(DocumentChunk.document_id == doc_uuid)
                .order_by(DocumentChunk.chunk_index)
            )
            chunks = chunk_res.scalars().all()
            order_text = "\n\n".join(c.content for c in chunks).strip()

    if not order_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either order_text or a processed document_id containing extracted text.",
        )

    service = CourtOrderService(rag_pipeline=RAGPipeline(db_session=db))
    generated = await service.generate_reply(
        order_text=order_text,
        respondent_name=body.respondent_name,
        respondent_cnic=body.respondent_cnic,
        counsel_name=body.counsel_name,
        additional_facts=body.additional_facts,
    )

    record = CourtOrderReply(
        document_id=doc_uuid,
        owner_user_id=record_owner_id,
        order_type=generated.order_type,
        applicable_procedure=generated.applicable_procedure,
        issuing_court=generated.issuing_court,
        case_number=generated.case_number,
        response_deadline=generated.response_deadline,
        extracted_metadata=generated.extracted_metadata,
        retrieved_citations=generated.retrieved_citations,
        citation_warnings=generated.citation_warnings,
        verified=generated.verified,
        draft_reply_md=generated.draft_reply_md,
        disclaimer=generated.disclaimer,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    logger.info("court_order_reply_generated", reply_id=str(record.id), order_type=record.order_type)
    return CourtOrderReplyResponse.model_validate(record)


@router.get(
    "/",
    response_model=list[CourtOrderReplyResponse],
    summary="List recent court order replies",
)
@router.get(
    "",
    response_model=list[CourtOrderReplyResponse],
    include_in_schema=False,
)
async def list_court_order_replies(
    request: Request,
    limit: int = 20,
    db: AsyncSession = Depends(get_db),
) -> list[CourtOrderReplyResponse]:
    owner_id = get_scoped_owner_id(request)
    stmt = select(CourtOrderReply)
    if owner_id is not None:
        stmt = stmt.where(CourtOrderReply.owner_user_id == owner_id)
    stmt = stmt.order_by(CourtOrderReply.created_at.desc()).limit(limit)
    res = await db.execute(stmt)
    return [CourtOrderReplyResponse.model_validate(r) for r in res.scalars().all()]


@router.get(
    "/{reply_id}",
    response_model=CourtOrderReplyResponse,
    summary="Get a court order reply by ID",
)
async def get_court_order_reply(
    reply_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CourtOrderReplyResponse:
    owner_id = get_scoped_owner_id(request)
    rid = _parse_uuid_or_400(reply_id)
    stmt = select(CourtOrderReply).where(CourtOrderReply.id == rid)
    if owner_id is not None:
        stmt = stmt.where(CourtOrderReply.owner_user_id == owner_id)
    res = await db.execute(stmt)
    record = res.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Court order reply not found")
    return CourtOrderReplyResponse.model_validate(record)


@router.get(
    "/{reply_id}/docx",
    summary="Download court order reply as editable DOCX",
)
async def download_court_order_docx(
    reply_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Response:
    owner_id = get_scoped_owner_id(request)
    rid = _parse_uuid_or_400(reply_id)
    stmt = select(CourtOrderReply).where(CourtOrderReply.id == rid)
    if owner_id is not None:
        stmt = stmt.where(CourtOrderReply.owner_user_id == owner_id)
    res = await db.execute(stmt)
    record = res.scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Court order reply not found")

    service = CourtOrderService()
    docx_bytes = service.export_docx(record)
    filename = f"court-order-reply-{str(record.id)[:8]}.docx"
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
