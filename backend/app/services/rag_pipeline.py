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

    async def semantic_embedding(self, text_input: str) -> list[float] | None:
        """Never compare a synthetic vector with a semantic index."""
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

        return None

    async def embed_text(self, text_input: str) -> list[float]:
        """Compatibility utility. Synthetic vectors are never used for search."""
        vector = await self.semantic_embedding(text_input)
        if vector is not None:
            return vector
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
        logger.info("hybrid_search_started", query_length=len(query))

        # 1. Retrieve dense & sparse candidates
        dense_results = await self._dense_search(query, top_n=30, jurisdiction=jurisdiction, doc_type=doc_type)
        sparse_results = await self._sparse_search(query, top_n=30, jurisdiction=jurisdiction, doc_type=doc_type)

        # 2. Reciprocal Rank Fusion
        fused = self._reciprocal_rank_fusion(dense_results, sparse_results, k=60)

        # Keep one result per authority. Multiple matches in one judgment
        # should not crowd every other case off the first page.
        unique = {}
        for candidate in fused:
            unique.setdefault((candidate.jurisdiction, candidate.citation or candidate.id), candidate)
        reranked = await self._rerank(query, list(unique.values())[:25], top_k=top_k)

        # Transform to output dicts
        results: list[dict[str, Any]] = []
        for item in reranked:
            snippet = item.content[:300].replace("\n", " ").strip() + "..."
            results.append({
                "id": str(item.id),
                "retrieval_mode": "hybrid" if dense_results else "keyword",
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
        vec = await self.semantic_embedding(query)
        if vec is None:
            return []
        vec_str = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"

        # Construct parameter-safe query
        where_clauses = ["embedding IS NOT NULL"]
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

    # Add legal vocabulary to plain-language queries without restricting
    # results to specific statutes or jurisdictions.
    _LEGAL_TERMS = (
        (r"\b(?:deadlines?|time[- ]barred|out of time|too late to file)\b", "limitation prescribed period"),
        (r"\b(?:inherit\w*|heirs?|probate|deceased|intestate)\b", "succession estate"),
        (r"\b(?:cheques?|checks? bounced)\b", "negotiable instrument dishonour"),
        (r"\b(?:coerced|forced|duress|signed under threat)\b", "coercion consent"),
        (r"\b(?:custody|guardian\w*)\b.{0,80}\b(?:child|minor)\b", "guardians wards"),
        (r"\b(?:evict\w*|landlord|tenant)\b", "tenancy rent premises"),
        (r"\b(?:unpaid wages|fired|dismissed from work)\b", "employment termination labour"),
        (r"\b(?:damage to reputation|slander|libel)\b", "defamation"),
        (r"\b(?:scam\w*|defraud\w*)\b", "cheating fraud"),
        (r"\b(?:arrested|in jail)\b", "detention bail"),
        (r"\bcr\.?p\.?c\b", "criminal procedure"),
        (r"\bc\.?p\.?c\b", "civil procedure"),
        (r"\bp\.?p\.?c\b", "penal code"),
    )

    def _build_or_tsquery(self, query: str) -> str:
        """Build an OR-joined keyword query from bounded alphanumeric tokens."""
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
        for pattern, expansion in self._LEGAL_TERMS:
            if re.search(pattern, query, re.I):
                terms.extend(expansion.split())
        return " | ".join(dict.fromkeys(terms))

    async def _sparse_search(
        self,
        query: str,
        top_n: int = 30,
        jurisdiction: str | None = None,
        doc_type: str | None = None,
    ) -> list[ScoredChunk]:
        """BM25 over stemmed title and content terms, scoped to the active corpus."""
        ts_expr = self._build_or_tsquery(query)
        if not ts_expr:
            return []
        params: dict[str, Any] = {"words": ts_expr.replace(" | ", " "), "top_n": top_n}
        filters = ["TRUE"]
        if jurisdiction:
            filters.append("jurisdiction = :jurisdiction")
            params["jurisdiction"] = jurisdiction.upper()
        if doc_type:
            filters.append("doc_type = :doc_type")
            params["doc_type"] = doc_type.upper()
        # PostgreSQL supplies stemming and term positions. Only matching terms
        # contribute. The heading gets extra weight for explicit statute names.
        sql = f"""
            WITH docs AS (
                SELECT id, search_vector,
                       to_tsvector('english', coalesce(title, '') || ' ' || citation) AS heading,
                       greatest(1, length(search_vector)) AS dl
                FROM legal_corpus_chunks WHERE {' AND '.join(filters)}
            ), stats AS (
                SELECT count(*) AS n, avg(dl) AS avgdl FROM docs
            ), terms AS (
                SELECT unnest(tsvector_to_array(to_tsvector('english', :words))) AS term
            ), matches AS (
                SELECT d.id, d.dl, t.term, count(*) OVER (PARTITION BY t.term) AS df,
                       cardinality(v.positions) + CASE WHEN t.term = ANY(tsvector_to_array(d.heading))
                                                       THEN 3 ELSE 0 END AS tf
                FROM docs d
                CROSS JOIN LATERAL unnest(d.search_vector || d.heading) v
                JOIN terms t ON v.lexeme = t.term
            ), ranked AS (
                SELECT id, sum(ln(1 + (n - df + 0.5) / (df + 0.5))
                            * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * dl / avgdl))) AS rank_score
                FROM matches CROSS JOIN stats
                GROUP BY id ORDER BY rank_score DESC, id LIMIT :top_n
            )
            SELECT c.id, citation, title, content, jurisdiction, doc_type, metadata, rank_score
            FROM ranked JOIN legal_corpus_chunks c ON c.id = ranked.id
            ORDER BY rank_score DESC, c.id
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
