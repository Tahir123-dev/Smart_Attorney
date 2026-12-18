from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import structlog
from sqlalchemy import select

from app.database import async_session_factory, engine
from app.models.analysis import AnalysisResult, AnalysisStatus
from app.models.chunk import DocumentChunk
from app.models.document import Document, DocumentStatus
from app.models.legal_entity import EntityType, LegalEntity
from app.services.agent_system import AgentState, LegalAgentSystem
from app.services.document_processor import DocumentProcessor
from app.services.nlp_pipeline import NLPPipeline
from app.services.rag_pipeline import RAGPipeline
from app.services.storage_service import storage_service
from app.workers.celery_app import celery_app

logger = structlog.get_logger(__name__)


class UnreadableDocument(ValueError):
    """Permanent extraction error. Retrying the same input will not help."""


async def _run_job(document_id: str, analysis_id: str | None, process_first: bool, last_attempt: bool) -> None:
    # Celery calls asyncio.run once per job. Dispose pooled asyncpg connections
    # on their own loop, even on errors, before that loop is closed.
    try:
        if process_first:
            await _async_process_document(document_id)
        if analysis_id:
            await _async_run_analysis(analysis_id, document_id)
    except Exception as exc:
        if last_attempt or isinstance(exc, UnreadableDocument):
            reason = str(exc) if isinstance(exc, UnreadableDocument) else "Processing failed. Please try again."
            async with async_session_factory() as db:
                doc = await db.get(Document, uuid.UUID(document_id))
                if doc and doc.status in (DocumentStatus.PENDING, DocumentStatus.PROCESSING):
                    doc.status = DocumentStatus.FAILED
                    doc.failure_reason = reason
                if analysis_id:
                    analysis = await db.get(AnalysisResult, uuid.UUID(analysis_id))
                    if analysis and analysis.status != AnalysisStatus.COMPLETED:
                        analysis.status = AnalysisStatus.FAILED
                        analysis.completed_at = datetime.now(timezone.utc)
                        analysis.agent_trace = {"error": reason}
                await db.commit()
        raise
    finally:
        await engine.dispose()


async def _async_process_document(document_id: str) -> None:
    """Async implementation of document parsing, chunking, and entity extraction."""
    doc_uuid = uuid.UUID(document_id)
    doc_processor = DocumentProcessor()
    nlp_pipeline = NLPPipeline()
    rag_pipeline = RAGPipeline()

    async with async_session_factory() as session:
        # 1. Fetch Document
        result = await session.execute(select(Document).where(Document.id == doc_uuid))
        doc = result.scalar_one_or_none()
        if not doc:
            logger.error("document_not_found_in_worker", doc_id=document_id)
            raise ValueError(f"Document {document_id} not found in database")

        if doc.status in (DocumentStatus.EXTRACTED, DocumentStatus.ANALYZED):
            return  # Redelivery or retry after extraction succeeded.
        if doc.status == DocumentStatus.FAILED:
            raise UnreadableDocument("This document is unavailable.")
        doc.status = DocumentStatus.PROCESSING
        await session.commit()

        try:
            storage_key = doc.storage_key or doc.filename
            storage_backend = getattr(doc, "storage_backend", None) or "local"
            suffix = Path(doc.filename).suffix.lower() or ".pdf"

            # Fetch & decrypt from MinIO/S3 (or encrypted local fallback)
            raw_bytes = await storage_service.read_document(storage_key, storage_backend)

            # 2. Module 4.1: Process & Chunk inside auto-cleaned temp file
            with storage_service.decrypted_temp_file(raw_bytes, suffix=suffix) as temp_path:
                processed = await doc_processor.process_document(str(temp_path), doc.mime_type)
            if not processed.text.strip() or not processed.chunks:
                raise UnreadableDocument("No readable text. Run OCR on scanned pages or type the case details.")
            doc.page_count = processed.page_count

            # 3. Store Chunks & Generate Embeddings
            for c in processed.chunks:
                # Generate embedding vector
                emb = await rag_pipeline.semantic_embedding(c.content)
                db_chunk = DocumentChunk(
                    document_id=doc.id,
                    chunk_index=c.index,
                    content=c.content,
                    section_type=c.section_type,
                    token_count=c.token_count,
                    parent_metadata=c.parent_metadata,
                    embedding=emb,
                )
                session.add(db_chunk)

            # 4. Module 4.2: NLP Entity Extraction
            entities_res = await nlp_pipeline.extract_entities(processed.text)
            for ent in entities_res.all_entities:
                try:
                    e_type = EntityType[ent.entity_type]
                except KeyError:
                    continue

                db_ent = LegalEntity(
                    document_id=doc.id,
                    entity_type=e_type,
                    value=ent.value,
                    confidence=ent.confidence,
                    span_start=ent.span_start,
                    span_end=ent.span_end,
                )
                session.add(db_ent)

            doc.status = DocumentStatus.EXTRACTED
            await session.commit()
            logger.info("document_processing_succeeded", doc_id=document_id, chunks=len(processed.chunks))

        except Exception as exc:
            logger.exception("document_processing_failed", doc_id=document_id, error=str(exc))
            await session.rollback()
            raise


@celery_app.task(bind=True, max_retries=2, default_retry_delay=10)
def process_document_task(self, document_id: str) -> dict[str, Any]:
    """Celery task to run document extraction and NLP pipelines."""
    try:
        asyncio.run(_run_job(document_id, None, True, self.request.retries >= self.max_retries))
        return {"status": "success", "document_id": document_id}
    except UnreadableDocument:
        raise
    except Exception as exc:
        raise self.retry(exc=exc)


async def _async_run_analysis(analysis_id: str, document_id: str) -> None:
    """Async execution of LangGraph multi-agent legal analysis and verification."""
    a_uuid = uuid.UUID(analysis_id)
    d_uuid = uuid.UUID(document_id)

    async with async_session_factory() as session:
        # Load analysis & document
        res_a = await session.execute(select(AnalysisResult).where(AnalysisResult.id == a_uuid))
        analysis = res_a.scalar_one_or_none()
        res_d = await session.execute(select(Document).where(Document.id == d_uuid))
        doc = res_d.scalar_one_or_none()

        if not analysis or not doc:
            logger.error("analysis_or_doc_not_found", a_id=analysis_id, d_id=document_id)
            raise ValueError(f"Analysis {analysis_id} or document {document_id} not found in database")

        if analysis.status == AnalysisStatus.COMPLETED:
            return
        analysis.status = AnalysisStatus.RUNNING
        await session.commit()

        try:
            if doc.mime_type == "text/plain":
                # The encrypted typed submission preserves paragraphs exactly.
                # Joining overlapping search chunks would duplicate user facts.
                raw = await storage_service.read_document(doc.storage_key or doc.filename, doc.storage_backend or "local")
                full_text = raw.decode("utf-8")
            else:
                res_c = await session.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id == d_uuid).order_by(DocumentChunk.chunk_index)
                )
                full_text = "\n\n".join(c.content for c in res_c.scalars().all())

            if not full_text.strip():
                raise UnreadableDocument("No readable case facts were found.")

            res_e = await session.execute(select(LegalEntity).where(LegalEntity.document_id == d_uuid))
            entities_records = res_e.scalars().all()

            court_ent = next((e.value for e in entities_records if e.entity_type == EntityType.COURT), None)
            case_no_ent = next((e.value for e in entities_records if e.entity_type == EntityType.CASE_NUMBER), None)
            city_ent = next((e.value for e in entities_records if e.entity_type == EntityType.JURISDICTION), None)

            entities_dict: dict[str, Any] = {
                "claim_amount_pkr": next(
                    (float(e.value.removeprefix("PKR ").replace(",", "")) for e in entities_records
                     if e.entity_type == EntityType.AMOUNT), None
                ),
                "court_name": court_ent,
                "case_number": case_no_ent,
                "jurisdiction_city": city_ent,
                "petitioners": [e.value for e in entities_records if e.entity_type == EntityType.PETITIONER],
                "respondents": [e.value for e in entities_records if e.entity_type == EntityType.RESPONDENT],
                "invoked_statutes": [e.value for e in entities_records if e.entity_type == EntityType.STATUTE],
                "statutory_provisions": [e.value for e in entities_records if e.entity_type == EntityType.PROVISION],
                "disputed_dates": [e.value for e in entities_records if e.entity_type == EntityType.DATE],
            }

            initial_state: AgentState = {
                "raw_text": full_text,
                "extracted_entities": entities_dict,
                "document_sections": [],
                "search_queries": [],
                "retrieved_precedents": [],
                "case_analysis": "",
                "draft_report": "",
                "citation_errors": [],
                "retry_count": 0,
                "is_verified": False,
                "error": None,
            }

            # Run Module 4.4 Multi-Agent system
            agent_system = LegalAgentSystem()
            final_state = await agent_system.run(initial_state)

            # Persist outcomes
            analysis.case_summary = final_state.get("case_analysis")
            analysis.legal_report_md = final_state.get("draft_report")
            analysis.citations = final_state.get("retrieved_precedents")
            analysis.verified = final_state.get("is_verified", False)
            analysis.retry_count = final_state.get("retry_count", 0)
            analysis.agent_trace = {
                "review_required": not analysis.verified,
                "citation_errors": final_state.get("citation_errors", []),
                "draft_mode": final_state.get("draft_mode", "template"),
            }
            analysis.status = AnalysisStatus.COMPLETED
            analysis.completed_at = datetime.now(timezone.utc)

            doc.status = DocumentStatus.ANALYZED
            await session.commit()
            logger.info("analysis_succeeded", a_id=analysis_id, verified=analysis.verified)

        except Exception as exc:
            logger.exception("analysis_failed", a_id=analysis_id, error=str(exc))
            await session.rollback()
            raise


@celery_app.task(bind=True, max_retries=2, default_retry_delay=15)
def run_analysis_task(self, analysis_id: str, document_id: str, process_first: bool = False) -> dict[str, Any]:
    """Celery task to run the LangGraph Multi-Agent legal analysis workflow."""
    try:
        asyncio.run(_run_job(document_id, analysis_id, process_first, self.request.retries >= self.max_retries))
        return {"status": "success", "analysis_id": analysis_id}
    except UnreadableDocument:
        raise
    except Exception as exc:
        raise self.retry(exc=exc)
