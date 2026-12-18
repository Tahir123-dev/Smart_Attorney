from __future__ import annotations

from typing import Any

import structlog
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas.analysis import SearchQuery, SearchResult
from app.services.rag_pipeline import RAGPipeline

logger = structlog.get_logger(__name__)

router = APIRouter()


class EmbedRequest(BaseModel):
    """Payload for the embed utility endpoint."""
    text: str


class EmbedResponse(BaseModel):
    """Embedding vector response."""
    embedding: list[float]


# ── POST /search/ ────────────────────────────────────────────────────────


@router.post(
    "",
    response_model=list[SearchResult],
    include_in_schema=False,
)
@router.post(
    "/",
    response_model=list[SearchResult],
    summary="Search the legal corpus via RAG pipeline",
)
async def search_corpus(
    body: SearchQuery,
    db: AsyncSession = Depends(get_db),
) -> list[SearchResult]:
    """Run a RAG pipeline search against the legal corpus.

    Accepts query, jurisdiction, doc_type, and top_k either directly or inside filters.
    """
    try:
        pipeline = RAGPipeline(db_session=db)

        top_k = body.top_k or 10
        jurisdiction = body.jurisdiction
        doc_type = body.doc_type

        # Support nested filters as well for backwards compatibility
        if body.filters:
            top_k = body.filters.get("top_k", top_k)
            jurisdiction = body.filters.get("jurisdiction", jurisdiction)
            doc_type = body.filters.get("doc_type", doc_type)

        results: list[dict[str, Any]] = await pipeline.search(
            query=body.query,
            top_k=top_k,
            jurisdiction=jurisdiction,
            doc_type=doc_type,
        )

        return [SearchResult(**r) for r in results]

    except Exception as exc:
        logger.error("search_failed", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Search failed. Please try again.",
        )


# ── POST /search/embed ──────────────────────────────────────────────────


@router.post(
    "/embed",
    response_model=EmbedResponse,
    summary="Generate an embedding vector (utility / testing)",
)
async def embed_text(body: EmbedRequest) -> EmbedResponse:
    """Return the embedding vector for a piece of text."""
    try:
        pipeline = RAGPipeline()
        vector = await pipeline.semantic_embedding(body.text)
        if vector is None:
            raise HTTPException(status_code=503, detail="Semantic embeddings unavailable. Keyword search is available.")
        return EmbedResponse(embedding=vector)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("embed_failed", error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Embedding generation failed.",
        )
