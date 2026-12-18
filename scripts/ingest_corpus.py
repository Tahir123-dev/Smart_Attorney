"""Batch-embed and bulk-insert `data/processed/corpus_chunks.jsonl` into PostgreSQL (`pgvector`).

Features:
- Automatically loads `.env.local` and `backend/.env` so it uses your configured
  Gemini or OpenAI embedding model (`gemini-embedding-001` / `text-embedding-3-small`, 1536 dims).
- Uses `httpx` directly against the OpenAI-compatible `/embeddings` endpoint (works in both
  local `backend/.venv` and Docker).
- Resumable & idempotent: skips chunks whose `(jurisdiction, citation, chunk_index)` already exist.
- Creates HNSW (`pgvector`) + GIN (`tsvector`) indexes for fast Hybrid RAG search.

Usage:
  python scripts/ingest_corpus.py
  python scripts/ingest_corpus.py --reset          # wipe existing chunks and re-ingest
  python scripts/ingest_corpus.py --batch-size 32  # custom embedding batch size
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import re
import sys
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import text, update

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_JSONL = ROOT_DIR / "data" / "processed" / "corpus_chunks.jsonl"


def load_dotenv_file(path: Path) -> None:
    """Minimal .env loader that populates os.environ without overwriting existing vars."""
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


# Load environment BEFORE importing backend settings
load_dotenv_file(ROOT_DIR / "backend" / ".env")
load_dotenv_file(ROOT_DIR / ".env.local")
load_dotenv_file(ROOT_DIR / ".env")

sys.path.insert(0, str(ROOT_DIR / "backend"))

from app.config import settings  # noqa: E402
from app.database import Base, async_session_factory, engine  # noqa: E402
from app.models.corpus import LegalCorpusChunk  # noqa: E402


async def embed_batch(
    client: httpx.AsyncClient,
    texts: list[str],
    api_key: str,
    api_base: str,
    model: str,
    dimensions: int,
    allow_fallback: bool = False,
) -> list[list[float] | None]:
    """Embed a batch of texts using the OpenAI-compatible /embeddings endpoint with retries."""
    if not api_key:
        if allow_fallback:
            return [None] * len(texts)
        raise RuntimeError(
            "No embedding API key found (AI_API_KEY / GEMINI_API_KEY / OPENAI_API_KEY). "
            "Set one in .env.local or pass --allow-offline-fallback for offline testing."
        )

    url = f"{api_base.rstrip('/')}/embeddings"
    payload = {
        "model": model,
        "input": [t[:7500] for t in texts],
        "dimensions": dimensions,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    last_err: Exception | None = None
    for attempt in range(1, 10):
        try:
            resp = await client.post(url, json=payload, headers=headers, timeout=90.0)
            if resp.status_code in (429, 500, 502, 503, 504):
                try:
                    err_msg = str(resp.json().get("error", {}).get("message", resp.text))
                except Exception:
                    err_msg = resp.text
                body_snippet = " ".join(err_msg.split())[:700]
                last_err = RuntimeError(f"HTTP {resp.status_code}: {body_snippet}")
                if "PerDay" in body_snippet or "per day" in body_snippet.lower():
                    print(f"  [Embed] Daily quota exhausted: {body_snippet}")
                    break
                retry_after = resp.headers.get("retry-after")
                delay_m = re.search(r"retry\s+in\s+([0-9]+(?:\.[0-9]+)?)s", body_snippet, re.IGNORECASE)
                if retry_after and retry_after.isdigit():
                    wait = int(retry_after) + 2
                elif delay_m:
                    wait = math.ceil(float(delay_m.group(1))) + 2
                else:
                    wait = min(65, 15 * attempt)
                print(f"  [Embed] HTTP {resp.status_code} on attempt {attempt}: {body_snippet}")
                print(f"  [Embed] Waiting {wait}s before retry...")
                await asyncio.sleep(wait)
                continue
            resp.raise_for_status()
            data = resp.json()
            items = data.get("data", [])
            if items and all(isinstance(x, dict) and "index" in x for x in items):
                items = sorted(items, key=lambda x: x["index"])
            vectors = [item["embedding"] for item in items]
            if len(vectors) != len(texts):
                raise RuntimeError(
                    f"Embedding count mismatch: sent {len(texts)}, got {len(vectors)}"
                )
            if vectors and len(vectors[0]) != dimensions:
                raise RuntimeError(
                    f"Embedding dimension mismatch: expected {dimensions}, got {len(vectors[0])}"
                )
            return vectors
        except Exception as exc:
            last_err = exc
            wait = min(20, 2 ** attempt)
            print(f"  [Embed] Error on attempt {attempt}: {exc}; retrying in {wait}s...")
            await asyncio.sleep(wait)

    if allow_fallback:
        print(f"  [Embed] Indexing keywords only after error: {last_err}")
        return [None] * len(texts)
    raise RuntimeError(f"Batch embedding failed after retries: {last_err}")


async def ensure_tables_and_indexes() -> None:
    """Ensure pgvector extension and legal_corpus_chunks table exist."""
    async with engine.begin() as conn:
        await conn.execute(text('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"'))
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)


async def create_search_indexes() -> None:
    """Create HNSW (dense) and GIN (sparse) indexes on legal_corpus_chunks."""
    async with engine.begin() as conn:
        await conn.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS idx_corpus_embedding_hnsw
                ON legal_corpus_chunks
                USING hnsw (embedding vector_cosine_ops)
                """
            )
        )
        await conn.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS idx_corpus_search_vector_gin
                ON legal_corpus_chunks
                USING gin (search_vector)
                """
            )
        )
    print("[DB] Verified HNSW (embedding) and GIN (search_vector) indexes.")


def interleave_balanced(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Round-robin records (~60% PK across all acts, ~20% IN, ~20% UK) so every run is balanced."""
    curated: list[dict[str, Any]] = []
    pk_buckets: dict[str, deque[dict[str, Any]]] = defaultdict(deque)
    in_q: deque[dict[str, Any]] = deque()
    uk_q: deque[dict[str, Any]] = deque()

    for rec in records:
        meta = rec.get("metadata") or {}
        if meta.get("curated_seed"):
            curated.append(rec)
            continue
        jur = rec.get("jurisdiction", "PK")
        if jur == "PK":
            pk_buckets[str(meta.get("act", "other"))].append(rec)
        elif jur == "IN":
            in_q.append(rec)
        else:
            uk_q.append(rec)

    # First flatten PK statutes round-robin across acts (largest core statutes first)
    pk_q: deque[dict[str, Any]] = deque()
    pk_keys = sorted(pk_buckets.keys(), key=lambda k: -len(pk_buckets[k]))
    while pk_keys:
        next_keys: list[str] = []
        for k in pk_keys:
            pk_q.append(pk_buckets[k].popleft())
            if pk_buckets[k]:
                next_keys.append(k)
        pk_keys = next_keys

    ordered = list(curated)
    pattern = ("PK", "PK", "PK", "IN", "UK", "PK", "PK", "PK", "IN", "UK")
    queues = {"PK": pk_q, "IN": in_q, "UK": uk_q}
    while pk_q or in_q or uk_q:
        for slot in pattern:
            if queues[slot]:
                ordered.append(queues[slot].popleft())
    return ordered


async def ingest(
    jsonl_path: Path,
    batch_size: int = 20,
    delay: float = 1.0,
    reset: bool = False,
    limit: int | None = None,
    balanced: bool = False,
    allow_fallback: bool = False,
) -> None:
    if not jsonl_path.is_file():
        raise FileNotFoundError(
            f"Corpus JSONL not found at {jsonl_path}. Run `python scripts/build_corpus_jsonl.py` first."
        )

    records: list[dict[str, Any]] = []
    with jsonl_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                records.append(json.loads(line))
    if balanced:
        records = interleave_balanced(records)
    if limit is not None:
        records = records[:limit]

    api_key = settings.OPENAI_API_KEY
    api_base = settings.effective_api_base or "https://api.openai.com/v1"
    model = settings.EMBEDDING_MODEL
    dimensions = settings.EMBEDDING_DIMENSIONS

    print(f"[Config] DB: {settings.DATABASE_URL.split('@')[-1]}")
    print(f"[Config] Embedding API: {api_base} | model={model} | dims={dimensions}")
    print(f"[Config] Loaded {len(records)} chunks from {jsonl_path}")

    await ensure_tables_and_indexes()

    async with async_session_factory() as session:
        if reset:
            await session.execute(text("TRUNCATE TABLE legal_corpus_chunks"))
            await session.commit()
            print("[DB] Truncated legal_corpus_chunks (--reset).")

        existing_rows = await session.execute(
            text(
                """
                SELECT jurisdiction, citation, COALESCE(metadata->>'chunk_index', '0') AS cidx,
                       id, embedding IS NULL AS needs_embedding
                FROM legal_corpus_chunks
                """
            )
        )
        existing = {(r[0], r[1], str(r[2])): r for r in existing_rows}
        print(f"[DB] Existing rows in legal_corpus_chunks: {len(existing)}")

        def key(rec):
            return rec["jurisdiction"], rec["citation"], str((rec.get("metadata") or {}).get("chunk_index", 0))

        pending = [
            rec for rec in records
            if key(rec) not in existing or (api_key and existing[key(rec)].needs_embedding)
        ]
        print(f"[DB] New chunks and missing vectors to process: {len(pending)}")

        t0 = time.perf_counter()
        processed = 0

        async with httpx.AsyncClient(follow_redirects=True) as client:
            for start in range(0, len(pending), batch_size):
                batch = pending[start : start + batch_size]
                embed_inputs = [f"{r['title']}\n{r['content']}" for r in batch]
                vectors = await embed_batch(
                    client=client,
                    texts=embed_inputs,
                    api_key=api_key,
                    api_base=api_base,
                    model=model,
                    dimensions=dimensions,
                    allow_fallback=allow_fallback,
                )

                db_objs = [
                    LegalCorpusChunk(
                        jurisdiction=rec["jurisdiction"][:4],
                        doc_type=rec["doc_type"][:20],
                        citation=rec["citation"][:255],
                        title=rec["title"][:500],
                        content=rec["content"],
                        metadata_=rec.get("metadata") or {},
                        embedding=vec,
                    )
                    for rec, vec in zip(batch, vectors) if key(rec) not in existing
                ]
                for rec, vec in zip(batch, vectors):
                    row = existing.get(key(rec))
                    if row is not None and vec is not None:
                        await session.execute(
                            update(LegalCorpusChunk)
                            .where(LegalCorpusChunk.id == row.id, LegalCorpusChunk.embedding.is_(None),
                                   LegalCorpusChunk.content == rec["content"])
                            .values(embedding=vec)
                        )
                session.add_all(db_objs)
                await session.commit()
                processed += len(batch)
                elapsed = time.perf_counter() - t0
                print(f"  [Progress] {processed}/{len(pending)} chunks processed ({elapsed:.1f}s)")
                # Pause between batches to respect per-minute embedding quota
                if api_key and delay > 0 and start + batch_size < len(pending):
                    await asyncio.sleep(delay)

    await create_search_indexes()

    # Final verification summary
    async with async_session_factory() as session:
        summary = await session.execute(
            text(
                """
                SELECT jurisdiction, doc_type, COUNT(*)
                FROM legal_corpus_chunks
                GROUP BY jurisdiction, doc_type
                ORDER BY jurisdiction, doc_type
                """
            )
        )
        missing = await session.execute(
            text("SELECT COUNT(*) FROM legal_corpus_chunks WHERE embedding IS NULL")
        )
        print("\n=== Ingestion Complete ===")
        total = 0
        for jur, dtype, cnt in summary.fetchall():
            print(f"  {jur} / {dtype}: {cnt}")
            total += cnt
        print(f"  TOTAL CHUNKS: {total}")
        print(f"  MISSING EMBEDDINGS: {missing.scalar()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch-embed and ingest legal corpus into PostgreSQL.")
    parser.add_argument("--input", type=Path, default=DEFAULT_JSONL, help="Path to corpus_chunks.jsonl")
    parser.add_argument("--batch-size", type=int, default=20, help="Chunks per embedding API call")
    parser.add_argument("--delay", type=float, default=1.0, help="Seconds to sleep between batches")
    parser.add_argument("--reset", action="store_true", help="Truncate legal_corpus_chunks before ingesting")
    parser.add_argument("--limit", type=int, default=None, help="Optional limit on chunks to ingest")
    parser.add_argument(
        "--balanced",
        action="store_true",
        help="Interleave chunks across PK statutes, IN judgments, and UK judgments evenly",
    )
    parser.add_argument(
        "--allow-offline-fallback",
        action="store_true",
        help="Index keywords only when embeddings are unavailable",
    )
    args = parser.parse_args()

    asyncio.run(
        ingest(
            jsonl_path=args.input,
            batch_size=args.batch_size,
            delay=args.delay,
            reset=args.reset,
            limit=args.limit,
            balanced=args.balanced,
            allow_fallback=args.allow_offline_fallback,
        )
    )


if __name__ == "__main__":
    main()
