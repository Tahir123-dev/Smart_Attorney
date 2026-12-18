from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass, field
from typing import Any

import structlog
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import async_session_factory

logger = structlog.get_logger(__name__)

# Fallback OpenAI client import
try:
    import openai
    _OPENAI_AVAILABLE = True
except ImportError:
    _OPENAI_AVAILABLE = False

# Fallback Cohere client import
try:
    import cohere
    _COHERE_AVAILABLE = True
except ImportError:
    _COHERE_AVAILABLE = False


@dataclass
class ScoredChunk:
    id: str
    citation: str
    title: str
    content: str
    score: float
    jurisdiction: str
    doc_type: str
    metadata_: dict[str, Any] = field(default_factory=dict)


@dataclass
class SearchResult:
    id: str
    citation: str
    title: str
    content: str
    relevance_score: float
    jurisdiction: str
    doc_type: str
    snippet: str


class RAGPipeline:
    """Module 4.3: Dual-retrieval Hybrid RAG Engine (Dense + Sparse + RRF + Cohere Rerank)."""

    def __init__(self, db_session: AsyncSession | None = None) -> None:
        self.session = db_session
        self._openai_client = None
        self._cohere_client = None

        if _OPENAI_AVAILABLE and settings.OPENAI_API_KEY:
            client_kwargs: dict[str, Any] = {"api_key": settings.OPENAI_API_KEY}
            if settings.effective_api_base:
                client_kwargs["base_url"] = settings.effective_api_base
            self._openai_client = openai.AsyncOpenAI(**client_kwargs)
        if _COHERE_AVAILABLE and settings.COHERE_API_KEY:
            self._cohere_client = cohere.AsyncClient(api_key=settings.COHERE_API_KEY)

    async def embed_text(self, text_input: str) -> list[float]:
        """Generate a dense embedding vector (1536-dim) with deterministic fallback."""
        if self._openai_client:
            try:
                resp = await self._openai_client.embeddings.create(
                    input=text_input[:8000],
                    model=settings.EMBEDDING_MODEL,
                    dimensions=settings.EMBEDDING_DIMENSIONS,
                )
                return resp.data[0].embedding
            except Exception as e:
                logger.warning("openai_embedding_failed_using_fallback", error=str(e))

        # Deterministic pseudo-embedding for testing/offline mode
        # Projects md5 hash bytes into 1536 float dimensions
        dim = settings.EMBEDDING_DIMENSIONS
        h = hashlib.sha256(text_input.encode()).digest()
        vec = []
        for i in range(dim):
            byte_val = h[i % len(h)]
            # normalize to [-1, 1]
            vec.append(math.sin(byte_val + i))
        # unit normalize
        norm = math.sqrt(sum(x * x for x in vec)) or 1.0
        return [x / norm for x in vec]

    async def search(
        self,
        query: str,
        filters: dict[str, Any] | None = None,
        top_k: int = 10,
        jurisdiction: str | None = None,
        doc_type: str | None = None,
    ) -> list[dict[str, Any]]:
        """Run end-to-end hybrid search: Dense + Sparse -> RRF -> Rerank."""
        logger.info("hybrid_search_started", query=query[:80], filters=filters)

        # 1. Retrieve dense & sparse candidates
        dense_results = await self._dense_search(query, top_n=30, jurisdiction=jurisdiction, doc_type=doc_type)
        sparse_results = await self._sparse_search(query, top_n=30, jurisdiction=jurisdiction, doc_type=doc_type)

        # 2. Reciprocal Rank Fusion
        fused = self._reciprocal_rank_fusion(dense_results, sparse_results, k=60)

        # 3. Re-ranking
        reranked = await self._rerank(query, fused[:25], top_k=top_k)

        # Transform to output dicts
        results: list[dict[str, Any]] = []
        for item in reranked:
            snippet = item.content[:300].replace("\n", " ").strip() + "..."
            results.append({
                "id": str(item.id),
                "citation": item.citation,
                "title": item.title,
                "content": item.content,
                "score": round(item.score, 4),
                "relevance_score": round(item.score, 4),
                "jurisdiction": item.jurisdiction,
                "doc_type": item.doc_type,
                "snippet": snippet,
            })

        logger.info("hybrid_search_completed", returned_count=len(results))
        return results

    async def _dense_search(
        self,
        query: str,
        top_n: int = 30,
        jurisdiction: str | None = None,
        doc_type: str | None = None,
    ) -> list[ScoredChunk]:
        """Dense semantic search using pgvector cosine distance."""
        vec = await self.embed_text(query)
        vec_str = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"

        # Construct parameter-safe query
        where_clauses = ["1=1"]
        params: dict[str, Any] = {"vec": vec_str, "top_n": top_n}

        if jurisdiction:
            where_clauses.append("jurisdiction = :jurisdiction")
            params["jurisdiction"] = jurisdiction.upper()
        if doc_type:
            where_clauses.append("doc_type = :doc_type")
            params["doc_type"] = doc_type.upper()

        where_sql = " AND ".join(where_clauses)
        sql = f"""
            SELECT id, citation, title, content, jurisdiction, doc_type, metadata,
                   1 - (embedding <=> CAST(:vec AS vector)) as sim_score
            FROM legal_corpus_chunks
            WHERE {where_sql}
            ORDER BY embedding <=> CAST(:vec AS vector)
            LIMIT :top_n
        """

        chunks: list[ScoredChunk] = []
        try:
            async def _run(s: AsyncSession):
                res = await s.execute(text(sql), params)
                return res.fetchall()

            if self.session:
                rows = await _run(self.session)
            else:
                async with async_session_factory() as session:
                    rows = await _run(session)

            for row in rows:
                chunks.append(
                    ScoredChunk(
                        id=str(row.id),
                        citation=row.citation,
                        title=row.title or "",
                        content=row.content,
                        score=float(row.sim_score or 0.0),
                        jurisdiction=row.jurisdiction,
                        doc_type=row.doc_type,
                        metadata_=row.metadata or {},
                    )
                )
        except Exception as e:
            logger.warning("dense_search_query_failed", error=str(e))

        return chunks

    _SPARSE_STOPWORDS = frozenset({
        "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "for", "from",
        "has", "have", "how", "i", "if", "in", "is", "it", "me", "my", "of", "on",
        "or", "our", "should", "that", "the", "their", "them", "this", "to", "under",
        "us", "was", "we", "what", "when", "where", "which", "who", "will", "with", "you",
    })

    def _build_or_tsquery(self, query: str) -> str:
        """Build a safe OR-joined PostgreSQL tsquery string (BM25-style partial matching)."""
        raw_tokens = re.findall(r"[A-Za-z0-9]+", query.lower())
        seen: set[str] = set()
        terms: list[str] = []
        for tok in raw_tokens:
            if len(tok) < 2 or tok in self._SPARSE_STOPWORDS or tok in seen:
                continue
            seen.add(tok)
            terms.append(tok)
            if len(terms) >= 16:
                break
        if not terms:
            terms = [tok for tok in raw_tokens if tok][:6]
        return " | ".join(terms)

    async def _sparse_search(
        self,
        query: str,
        top_n: int = 30,
        jurisdiction: str | None = None,
        doc_type: str | None = None,
    ) -> list[ScoredChunk]:
        """Sparse lexical full-text search using PostgreSQL tsvector (GIN) and OR-based ts_rank_cd."""
        ts_expr = self._build_or_tsquery(query)
        if not ts_expr:
            return []

        where_clauses = ["search_vector @@ to_tsquery('english', :ts_expr)"]
        params: dict[str, Any] = {"ts_expr": ts_expr, "top_n": top_n}

        if jurisdiction:
            where_clauses.append("jurisdiction = :jurisdiction")
            params["jurisdiction"] = jurisdiction.upper()
        if doc_type:
            where_clauses.append("doc_type = :doc_type")
            params["doc_type"] = doc_type.upper()

        where_sql = " AND ".join(where_clauses)
        sql = f"""
            SELECT id, citation, title, content, jurisdiction, doc_type, metadata,
                   ts_rank_cd(search_vector, to_tsquery('english', :ts_expr), 32) as rank_score
            FROM legal_corpus_chunks
            WHERE {where_sql}
            ORDER BY rank_score DESC
            LIMIT :top_n
        """

        chunks: list[ScoredChunk] = []
        try:
            async def _run(s: AsyncSession):
                res = await s.execute(text(sql), params)
                return res.fetchall()

            if self.session:
                rows = await _run(self.session)
            else:
                async with async_session_factory() as session:
                    rows = await _run(session)

            for row in rows:
                chunks.append(
                    ScoredChunk(
                        id=str(row.id),
                        citation=row.citation,
                        title=row.title or "",
                        content=row.content,
                        score=float(row.rank_score or 0.0),
                        jurisdiction=row.jurisdiction,
                        doc_type=row.doc_type,
                        metadata_=row.metadata or {},
                    )
                )
        except Exception as e:
            logger.warning("sparse_search_query_failed", error=str(e))

        return chunks

    def _reciprocal_rank_fusion(
        self,
        dense: list[ScoredChunk],
        sparse: list[ScoredChunk],
        k: int = 60,
        dense_weight: float = 0.75,
        sparse_weight: float = 0.25,
    ) -> list[ScoredChunk]:
        """Merge ranked lists using weighted Reciprocal Rank Fusion."""
        rrf_scores: dict[str, float] = {}
        doc_map: dict[str, ScoredChunk] = {}

        # Process dense semantic ranks
        for rank, item in enumerate(dense, start=1):
            doc_map[item.id] = item
            rrf_scores[item.id] = rrf_scores.get(item.id, 0.0) + (dense_weight / (k + rank))

        # Process sparse lexical ranks
        for rank, item in enumerate(sparse, start=1):
            doc_map[item.id] = item
            rrf_scores[item.id] = rrf_scores.get(item.id, 0.0) + (sparse_weight / (k + rank))

        # Apply jurisdiction priority weighting and re-sort by final boosted score
        fused: list[ScoredChunk] = []
        for doc_id, score in rrf_scores.items():
            item = doc_map[doc_id]
            # Give boost to Pakistani law over secondary persuasive authorities
            jurisdiction_multiplier = 1.25 if item.jurisdiction == "PK" else 1.0
            item.score = score * jurisdiction_multiplier
            fused.append(item)

        fused.sort(key=lambda c: c.score, reverse=True)
        return fused

    async def _rerank(
        self,
        query: str,
        candidates: list[ScoredChunk],
        top_k: int = 10,
    ) -> list[ScoredChunk]:
        """Cross-encoder re-ranking using Cohere Rerank API or fallback to normalized RRF."""
        if not candidates:
            return []

        if self._cohere_client:
            try:
                texts = [f"{c.title}\n{c.content}" for c in candidates]
                response = await self._cohere_client.rerank(
                    model="rerank-english-v3.0",
                    query=query,
                    documents=texts,
                    top_n=min(top_k, len(candidates)),
                )
                reranked: list[ScoredChunk] = []
                for result in response.results:
                    cand = candidates[result.index]
                    cand.score = float(result.relevance_score)
                    reranked.append(cand)
                return reranked
            except Exception as e:
                logger.warning("cohere_rerank_failed_using_rrf_fallback", error=str(e))

        # Fallback: normalize existing RRF scores to [0.0, 1.0]
        max_score = max((c.score for c in candidates), default=1.0) or 1.0
        for c in candidates:
            c.score = min(1.0, c.score / max_score)
        return candidates[:top_k]
