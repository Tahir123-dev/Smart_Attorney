"""Smart Attorney — Module 4.3 Hybrid RAG & Module 4.1 Latency Evaluation Suite.

Evaluates the live 1,975-chunk PostgreSQL (`pgvector` + `tsvector`) corpus against
FYP Proposal Objective 2 (`Precision@10 > 0.80`) and Objective 6 (`< 45s` latency):

1. Calls live FastAPI `POST /api/v1/search/` for all 25 curated Pakistani + IN/UK queries
   to compute Precision@10, Precision@5, MRR@10, Hit@1, Hit@5, Hit@10, and API latency.
2. Runs a Dense-Only vs. Sparse-Only vs. Hybrid RRF ablation directly against PostgreSQL
   (reusing 1 embedding vector per query — 25 embedding calls total).
3. Optionally benchmarks live Document Upload -> MinIO AES-256-GCM encryption -> Celery
   extraction -> completed report latency against the `< 45s` proposal target, then cleans up.

Outputs:
  - evaluation/rag_eval_results.json
  - evaluation/rag_eval_report.md

Usage:
  python evaluation/eval_rag.py
  python evaluation/eval_rag.py --skip-e2e-upload
"""

from __future__ import annotations

import argparse
import asyncio
import io
import json
import os
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import text

ROOT_DIR = Path(__file__).resolve().parent.parent
EVAL_DIR = ROOT_DIR / "evaluation"
DEFAULT_QUERIES = EVAL_DIR / "rag_benchmark_queries.json"
OUT_JSON = EVAL_DIR / "rag_eval_results.json"
OUT_MD = EVAL_DIR / "rag_eval_report.md"


def load_dotenv_file(path: Path) -> None:
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


load_dotenv_file(ROOT_DIR / "backend" / ".env")
load_dotenv_file(ROOT_DIR / ".env.local")
load_dotenv_file(ROOT_DIR / ".env")

sys.path.insert(0, str(ROOT_DIR / "backend"))

from app.config import settings  # noqa: E402
from app.database import async_session_factory  # noqa: E402
from app.services.rag_pipeline import RAGPipeline, ScoredChunk  # noqa: E402


def is_chunk_relevant(item: dict[str, Any], spec: dict[str, Any]) -> bool:
    """Objective relevance predicate matching expected jurisdiction, citation prefix, and optional terms."""
    jur = str(item.get("jurisdiction") or "").upper()
    cite = str(item.get("citation") or "").strip()
    title = str(item.get("title") or "").strip()
    content = str(item.get("content") or "").lower()

    allowed_jurs = [j.upper() for j in spec.get("relevant_jurisdictions", [])]
    if allowed_jurs and jur not in allowed_jurs:
        return False

    prefixes = spec.get("relevant_citation_prefixes", [])
    if prefixes:
        cite_l = cite.lower()
        title_l = title.lower()
        if not any(cite_l.startswith(p.lower()) or title_l.startswith(p.lower()) for p in prefixes):
            return False

    keywords_any = spec.get("relevant_keywords_any", [])
    if keywords_any:
        blob = f"{title.lower()} {content}"
        if not any(kw.lower() in blob for kw in keywords_any):
            return False

    return True


def score_ranked_list(items: list[dict[str, Any]], spec: dict[str, Any], k: int = 10) -> dict[str, Any]:
    """Compute Precision@k, Precision@5, MRR@k, and Hit@1/5/10 for a single query."""
    top_k = items[:k]
    flags = [is_chunk_relevant(it, spec) for it in top_k]
    rel_at_10 = sum(flags)
    rel_at_5 = sum(flags[:5])
    p_at_10 = rel_at_10 / float(k)
    p_at_5 = rel_at_5 / 5.0
    mrr = 0.0
    for rank, ok in enumerate(flags, start=1):
        if ok:
            mrr = 1.0 / rank
            break
    return {
        "returned": len(top_k),
        "relevant_at_10": rel_at_10,
        "precision_at_10": round(p_at_10, 4),
        "precision_at_5": round(p_at_5, 4),
        "mrr_at_10": round(mrr, 4),
        "hit_at_1": int(bool(flags and flags[0])),
        "hit_at_5": int(any(flags[:5])),
        "hit_at_10": int(any(flags)),
        "top_citations": [
            {
                "rank": i + 1,
                "jurisdiction": it.get("jurisdiction"),
                "citation": it.get("citation"),
                "score": it.get("score"),
                "relevant": flags[i],
            }
            for i, it in enumerate(top_k)
        ],
    }


async def embed_query_once(client: httpx.AsyncClient, query: str) -> list[float]:
    """Embed a single query using the configured Gemini/OpenAI embedding endpoint."""
    api_key = settings.OPENAI_API_KEY
    api_base = settings.effective_api_base or "https://api.openai.com/v1"
    if not api_key:
        raise RuntimeError("No embedding API key loaded from .env.local")
    resp = await client.post(
        f"{api_base.rstrip('/')}/embeddings",
        json={
            "model": settings.EMBEDDING_MODEL,
            "input": query[:4000],
            "dimensions": settings.EMBEDDING_DIMENSIONS,
        },
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        timeout=30.0,
    )
    resp.raise_for_status()
    return resp.json()["data"][0]["embedding"]


async def run_dense_with_vec(
    session: Any,
    vec: list[float],
    jurisdiction: str | None,
    top_n: int = 30,
) -> list[ScoredChunk]:
    vec_str = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"
    where_sql = "jurisdiction = :jurisdiction" if jurisdiction else "1=1"
    params: dict[str, Any] = {"vec": vec_str, "top_n": top_n}
    if jurisdiction:
        params["jurisdiction"] = jurisdiction.upper()
    sql = f"""
        SELECT id, citation, title, content, jurisdiction, doc_type, metadata,
               1 - (embedding <=> CAST(:vec AS vector)) AS sim_score
        FROM legal_corpus_chunks
        WHERE embedding IS NOT NULL AND {where_sql}
        ORDER BY embedding <=> CAST(:vec AS vector)
        LIMIT :top_n
    """
    rows = (await session.execute(text(sql), params)).fetchall()
    return [
        ScoredChunk(
            id=str(r.id),
            citation=r.citation,
            title=r.title or "",
            content=r.content,
            score=float(r.sim_score or 0.0),
            jurisdiction=r.jurisdiction,
            doc_type=r.doc_type,
            metadata_=r.metadata or {},
        )
        for r in rows
    ]


def chunks_to_dicts(chunks: list[ScoredChunk]) -> list[dict[str, Any]]:
    return [
        {
            "id": c.id,
            "citation": c.citation,
            "title": c.title,
            "content": c.content,
            "score": round(c.score, 4),
            "jurisdiction": c.jurisdiction,
            "doc_type": c.doc_type,
        }
        for c in chunks
    ]


async def benchmark_e2e_upload(api_url: str, internal_key: str) -> dict[str, Any]:
    """Measure live upload -> MinIO AES-256-GCM -> Celery extraction -> completed report (< 45s target)."""
    from docx import Document as DocxDoc

    buf = io.BytesIO()
    doc = DocxDoc()
    doc.add_heading("IN THE LAHORE HIGH COURT, LAHORE", level=1)
    doc.add_paragraph(
        "W.P. No. 4040 of 2026\n"
        "Muhammad Tariq VERSUS Federation of Pakistan & others\n\n"
        "BRIEF FACTS OF THE CASE:\n"
        "The Petitioner challenges an adverse show-cause notice dated 12/03/2026 regarding "
        "disputed commercial property valued at PKR 1.5 Crore in Lahore. The impugned notice "
        "violates Article 10-A and Article 199 of the Constitution of Pakistan 1973, Section 42 "
        "of the Specific Relief Act 1877, and Order XXXIX Rules 1 & 2 of the Code of Civil Procedure 1908.\n\n"
        "GROUNDS:\n"
        "1. No meaningful opportunity of hearing was afforded prior to coercive action.\n"
        "2. Prima facie case, balance of convenience, and irreparable loss favour interim relief.\n\n"
        "PRAYER:\n"
        "It is respectfully prayed that the impugned show-cause notice be declared illegal and suspended."
    )
    doc.save(buf)

    headers = {
        "X-Internal-Api-Key": internal_key,
        "X-User-Id": "eval-benchmark-user",
        "X-User-Role": "user",
    }

    t0 = time.perf_counter()
    async with httpx.AsyncClient(timeout=45.0) as client:
        up = await client.post(
            f"{api_url}/api/v1/documents/upload",
            headers=headers,
            files={
                "file": (
                    "eval_sample_petition.docx",
                    buf.getvalue(),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
        )
        up.raise_for_status()
        up_data = up.json()
        doc_id = up_data["id"]
        upload_ms = (time.perf_counter() - t0) * 1000

        status_val = "PENDING"
        while time.perf_counter() - t0 < 45:
            await asyncio.sleep(0.5)
            st = await client.get(f"{api_url}/api/v1/documents/{doc_id}/status", headers=headers)
            st.raise_for_status()
            status_val = st.json()["status"]
            if status_val in ("EXTRACTED", "ANALYZED", "FAILED"):
                break
        extract_s = time.perf_counter() - t0

        det = await client.get(f"{api_url}/api/v1/documents/{doc_id}", headers=headers)
        det_data = det.json() if det.status_code == 200 else {}
        report_status = "NOT_STARTED"
        if status_val in ("EXTRACTED", "ANALYZED"):
            response = await client.post(
                f"{api_url}/api/v1/analysis/", headers=headers, json={"document_id": doc_id}
            )
            response.raise_for_status()
            analysis_id = response.json()["id"]
            report_status = "PENDING"
            while time.perf_counter() - t0 < 45:
                await asyncio.sleep(0.5)
                status = await client.get(f"{api_url}/api/v1/analysis/{analysis_id}", headers=headers)
                status.raise_for_status()
                analysis = status.json()
                report_status = analysis["status"]
                if report_status == "COMPLETED" and not (analysis.get("legal_report_md") or "").strip():
                    report_status = "EMPTY"
                if report_status not in ("PENDING", "RUNNING"):
                    break
        report_s = time.perf_counter() - t0

    if status_val in ("EXTRACTED", "ANALYZED", "FAILED") and report_status not in ("PENDING", "RUNNING"):
        await cleanup_benchmark(doc_id)
    else:
        print(f"[Eval] Timed out. Leaving active benchmark job {doc_id} in place.")

    return {
        "status": status_val,
        "upload_ms": round(upload_ms, 1),
        "total_extract_seconds": round(extract_s, 2),
        "report_status": report_status,
        "total_report_seconds": round(report_s, 2),
        "under_45s_target": report_status == "COMPLETED" and report_s < 45.0,
        "storage_backend": up_data.get("storage_backend"),
        "is_encrypted": up_data.get("is_encrypted"),
        "chunks_count": det_data.get("chunks_count", 0),
        "entities_count": det_data.get("entities_count", 0),
    }


async def cleanup_benchmark(doc_id: str) -> None:
    async with async_session_factory() as session:
        row = (
            await session.execute(
                text("SELECT storage_key, storage_backend FROM documents WHERE id = CAST(:id AS uuid) AND owner_user_id = 'eval-benchmark-user'"),
                {"id": doc_id},
            )
        ).one_or_none()
        await session.execute(text("DELETE FROM documents WHERE id = CAST(:id AS uuid) AND owner_user_id = 'eval-benchmark-user'"), {"id": doc_id})
        await session.commit()

    # Best-effort cleanup of MinIO object if stored there
    if row and row.storage_backend == "minio" and row.storage_key:
        try:
            import boto3
            from botocore.config import Config as BotoConfig

            s3 = boto3.client(
                "s3",
                endpoint_url=os.environ.get("MINIO_ENDPOINT") or "http://localhost:9000",
                aws_access_key_id=os.environ.get("MINIO_ACCESS_KEY") or "minioadmin",
                aws_secret_access_key=os.environ.get("MINIO_SECRET_KEY") or "minioadmin123",
                region_name="us-east-1",
                config=BotoConfig(signature_version="s3v4", s3={"addressing_style": "path"}),
            )
            s3.delete_object(Bucket=os.environ.get("MINIO_BUCKET") or "smart-attorney-docs", Key=row.storage_key)
        except Exception:
            print("[Eval] Unable to remove the benchmark object from storage.")


def aggregate_metrics(per_query: list[dict[str, Any]]) -> dict[str, Any]:
    n = len(per_query) or 1
    return {
        "queries": len(per_query),
        "precision_at_10": round(sum(x["precision_at_10"] for x in per_query) / n, 4),
        "precision_at_5": round(sum(x["precision_at_5"] for x in per_query) / n, 4),
        "mrr_at_10": round(sum(x["mrr_at_10"] for x in per_query) / n, 4),
        "hit_at_1": round(sum(x["hit_at_1"] for x in per_query) / n, 4),
        "hit_at_5": round(sum(x["hit_at_5"] for x in per_query) / n, 4),
        "hit_at_10": round(sum(x["hit_at_10"] for x in per_query) / n, 4),
    }


def render_markdown_report(results: dict[str, Any]) -> str:
    corpus = results["corpus_stats"]
    api_m = results["modes"]["hybrid_api"]
    ablation = results["modes"]
    lat = results["latency_ms"]
    e2e = results.get("e2e_upload_benchmark")

    retrieval_modes = ", ".join(sorted({r.get("retrieval_mode", "unknown") for r in results["per_query_api"]}))
    p10_pass = "PASS" if api_m["precision_at_10"] > 0.80 else "NEEDS IMPROVEMENT"

    lines = [
        "# Smart Attorney — Hybrid RAG & Latency Evaluation Report",
        "",
        f"- **Generated:** `{results['generated_at']}`",
        f"- **Corpus Size:** `{corpus['total_chunks']}` chunks (`PK STATUTE`: {corpus['by_group'].get('PK/STATUTE', 0)}, "
        f"`PK JUDGMENT`: {corpus['by_group'].get('PK/JUDGMENT', 0)}, `IN JUDGMENT`: {corpus['by_group'].get('IN/JUDGMENT', 0)}, "
        f"`UK JUDGMENT`: {corpus['by_group'].get('UK/JUDGMENT', 0)})",
        f"- The API used {retrieval_modes} retrieval. The configured embedding model is {results['embedding_model']}.",
        f"- **Proposal Objective 2 (`Precision@10 > 0.80`):** **`{api_m['precision_at_10']:.4f}` ({p10_pass})**",
        "",
        "The default queries were used during tuning. Broad source and keyword matches do not establish legal correctness.",
        "",
        f"## 1. Retrieval comparison across {api_m['queries']} queries",
        "",
        "| Retrieval Mode | Precision@10 | Precision@5 | MRR@10 | Hit@1 | Hit@5 | Hit@10 |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for label, key in [
        ("Dense Only (`pgvector` HNSW)", "dense_only"),
        ("Sparse Only (PostgreSQL `tsvector`)", "sparse_only"),
        ("Hybrid RRF + PK Priority (DB Direct)", "hybrid_rrf_db"),
        ("**Live API search (`/api/v1/search/`)**", "hybrid_api"),
    ]:
        if key not in ablation:
            continue
        m = ablation[key]
        lines.append(
            f"| {label} | {m['precision_at_10']:.4f} | {m['precision_at_5']:.4f} | "
            f"{m['mrr_at_10']:.4f} | {m['hit_at_1']:.0%} | {m['hit_at_5']:.0%} | {m['hit_at_10']:.0%} |"
        )

    lines.extend([
        "",
        "## 1b. Breakdown by Query Type (Live API search)",
        "",
        "| Query Subset | Queries | Precision@10 | Precision@5 | MRR@10 | Hit@1 | Hit@10 |",
        "| :--- | :-: | :---: | :---: | :---: | :---: | :---: |",
    ])
    for label, key in [
        ("Statutory / Legal Queries", "statutory"),
        ("Plain-English Layman Citizen Queries (no Act names)", "layman"),
        ("Persuasive Precedents (India / UK)", "persuasive"),
    ]:
        m = results.get("by_query_type", {}).get(key)
        if m:
            lines.append(
                f"| {label} | {m['queries']} | {m['precision_at_10']:.4f} | {m['precision_at_5']:.4f} | "
                f"{m['mrr_at_10']:.4f} | {m['hit_at_1']:.0%} | {m['hit_at_10']:.0%} |"
            )

    lines.extend([
        "",
        "## 2. Live API Search Latency (`POST /api/v1/search/`, top_k=10)",
        "",
        "| Metric | Latency (ms) |",
        "| :--- | :---: |",
        f"| Mean | {lat['mean_ms']} ms |",
        f"| Median (p50) | {lat['median_ms']} ms |",
        f"| p95 | {lat['p95_ms']} ms |",
        f"| Min / Max | {lat['min_ms']} ms / {lat['max_ms']} ms |",
        "",
    ])

    if e2e:
        lines.extend([
            "## 3. End-to-End Document Processing Latency (Proposal Objective 6: `< 45s`)",
            "",
            "| Check | Measured Result |",
            "| :--- | :--- |",
            f"| Extraction / report | {e2e['status']} / {e2e.get('report_status', 'NOT_MEASURED')} |",
            f"| Storage Backend & Encryption | `{e2e['storage_backend']}` (AES-256-GCM encrypted: `{e2e['is_encrypted']}`) |",
            f"| Upload API Latency | `{e2e['upload_ms']} ms` |",
            f"| Upload through extraction | {e2e['total_extract_seconds']} s |",
            f"| Upload through report (under 45 s) | {e2e.get('total_report_seconds', 'unmeasured')} s "
            f"({'PASS' if e2e.get('report_status') == 'COMPLETED' and e2e['under_45s_target'] else 'NOT MET'}) |",
            f"| Extracted Output | `{e2e['chunks_count']}` chunks, `{e2e['entities_count']}` Pakistani legal entities |",
            "",
        ])

    lines.extend([
        "## 4. Per-Query Breakdown (Live API search)",
        "",
        "| ID | Category | P@10 | P@5 | MRR@10 | Latency | Top-1 Citation |",
        "| :-: | :--- | :---: | :---: | :---: | :---: | :--- |",
    ])
    for q in results["per_query_api"]:
        top1 = q["top_citations"][0]["citation"] if q["top_citations"] else "—"
        lines.append(
            f"| {q['id']} | {q['category']} | {q['precision_at_10']:.2f} | {q['precision_at_5']:.2f} | "
            f"{q['mrr_at_10']:.2f} | {q['latency_ms']} ms | `{top1}` |"
        )

    return "\n".join(lines) + "\n"


async def run_evaluation(
    queries_path: Path,
    api_url: str,
    internal_key: str,
    run_e2e: bool = True,
) -> dict[str, Any]:
    queries: list[dict[str, Any]] = json.loads(queries_path.read_text(encoding="utf-8"))

    # 1. Inspect live corpus stats
    async with async_session_factory() as session:
        rows = (
            await session.execute(
                text(
                    "SELECT jurisdiction, doc_type, COUNT(*) FROM legal_corpus_chunks "
                    "GROUP BY 1, 2 ORDER BY 1, 2"
                )
            )
        ).fetchall()
        by_group = {f"{r[0]}/{r[1]}": int(r[2]) for r in rows}
        total_chunks = sum(by_group.values())

    print(f"[Eval] Corpus total={total_chunks} ({by_group})")
    print(f"[Eval] Running {len(queries)} queries against live API ({api_url}) + DB ablation...")

    api_headers = {
        "X-Internal-Api-Key": internal_key,
        "X-User-Id": "eval-benchmark-user",
        "X-User-Role": "user",
        "Content-Type": "application/json",
    }

    per_query_api: list[dict[str, Any]] = []
    per_query_dense: list[dict[str, Any]] = []
    per_query_sparse: list[dict[str, Any]] = []
    per_query_hybrid_db: list[dict[str, Any]] = []
    latencies_ms: list[float] = []

    async with httpx.AsyncClient(timeout=30.0) as http_client:
        async with async_session_factory() as session:
            rag = RAGPipeline(db_session=session)
            for idx, q in enumerate(queries, start=1):
                jur = q.get("jurisdiction_filter")
                payload = {"query": q["query"], "jurisdiction": jur, "top_k": 10}

                # A. Live API search call + latency measurement
                t0 = time.perf_counter()
                resp = await http_client.post(f"{api_url}/api/v1/search/", headers=api_headers, json=payload)
                ms = round((time.perf_counter() - t0) * 1000, 1)
                resp.raise_for_status()
                api_items = resp.json()
                latencies_ms.append(ms)

                api_score = score_ranked_list(api_items, q, k=10)
                api_score.update({
                    "id": q["id"],
                    "query_type": q.get("query_type", "statutory"),
                    "category": q["category"],
                    "query": q["query"],
                    "retrieval_mode": api_items[0].get("retrieval_mode", "unknown") if api_items else "empty",
                    "latency_ms": ms,
                })
                per_query_api.append(api_score)

                # Score only retrieval modes available with this configuration.
                sparse_chunks = await rag._sparse_search(q["query"], top_n=30, jurisdiction=jur)
                per_query_sparse.append(score_ranked_list(chunks_to_dicts(sparse_chunks[:10]), q, k=10))
                if settings.OPENAI_API_KEY:
                    vec = await embed_query_once(http_client, q["query"])
                    dense_chunks = await run_dense_with_vec(session, vec, jurisdiction=jur, top_n=30)
                    fused_chunks = rag._reciprocal_rank_fusion(dense_chunks, sparse_chunks, k=60)
                    per_query_dense.append(score_ranked_list(chunks_to_dicts(dense_chunks[:10]), q, k=10))
                    per_query_hybrid_db.append(score_ranked_list(chunks_to_dicts(fused_chunks[:10]), q, k=10))

                print(
                    f"  [{idx:02d}/{len(queries)}] {q['id']} ({q['category']:28s}) "
                    f"P@10={api_score['precision_at_10']:.2f} MRR={api_score['mrr_at_10']:.2f} "
                    f"lat={ms:6.1f}ms | top1={api_score['top_citations'][0]['citation'] if api_score['top_citations'] else '-'}"
                )
                # Gentle pacing to stay well below Gemini's 100 RPM free-tier limit
                if settings.OPENAI_API_KEY:
                    await asyncio.sleep(0.35)

    e2e_result = None
    if run_e2e:
        print("[Eval] Running live E2E upload -> MinIO -> Celery extraction -> report latency probe...")
        e2e_result = await benchmark_e2e_upload(api_url, internal_key)
        print(
            f"[Eval] Upload to report {e2e_result['total_report_seconds']}s, {e2e_result['report_status']} "
            f"(backend={e2e_result['storage_backend']}, encrypted={e2e_result['is_encrypted']}, "
            f"chunks={e2e_result['chunks_count']}, entities={e2e_result['entities_count']})"
        )

    lat_sorted = sorted(latencies_ms)
    p95_idx = min(len(lat_sorted) - 1, int(0.95 * len(lat_sorted)))

    by_qtype: dict[str, dict[str, Any]] = {}
    for qt in ("statutory", "layman", "persuasive"):
        subset = [x for x in per_query_api if x.get("query_type") == qt]
        if subset:
            by_qtype[qt] = aggregate_metrics(subset)

    results = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "api_url": api_url,
        "embedding_model": settings.EMBEDDING_MODEL,
        "embedding_dimensions": settings.EMBEDDING_DIMENSIONS,
        "corpus_stats": {
            "total_chunks": total_chunks,
            "by_group": by_group,
        },
        "modes": {
            name: aggregate_metrics(scores) for name, scores in (
                ("dense_only", per_query_dense),
                ("sparse_only", per_query_sparse),
                ("hybrid_rrf_db", per_query_hybrid_db),
                ("hybrid_api", per_query_api),
            ) if scores
        },
        "by_query_type": by_qtype,
        "latency_ms": {
            "mean_ms": round(statistics.mean(latencies_ms), 1),
            "median_ms": round(statistics.median(latencies_ms), 1),
            "p95_ms": round(lat_sorted[p95_idx], 1),
            "min_ms": round(min(latencies_ms), 1),
            "max_ms": round(max(latencies_ms), 1),
        },
        "e2e_upload_benchmark": e2e_result,
        "per_query_api": per_query_api,
    }

    OUT_JSON.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    OUT_MD.write_text(render_markdown_report(results), encoding="utf-8")
    print(f"\n[Eval] Saved JSON -> {OUT_JSON}")
    print(f"[Eval] Saved Report -> {OUT_MD}")
    print("\n=== Final Summary ===")
    for k, m in results["modes"].items():
        print(f"  {k:15s}: P@10={m['precision_at_10']:.4f} P@5={m['precision_at_5']:.4f} MRR@10={m['mrr_at_10']:.4f} Hit@1={m['hit_at_1']:.0%} Hit@10={m['hit_at_10']:.0%}")
    print(f"  API Latency    : mean={results['latency_ms']['mean_ms']}ms median={results['latency_ms']['median_ms']}ms p95={results['latency_ms']['p95_ms']}ms")
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Smart Attorney Hybrid RAG Precision@10 and latency.")
    parser.add_argument("--queries", type=Path, default=DEFAULT_QUERIES)
    parser.add_argument("--api-url", type=str, default="http://localhost:8000")
    parser.add_argument(
        "--internal-key",
        type=str,
        default=os.environ.get("INTERNAL_API_KEY") or "smart-attorney-internal-key",
    )
    parser.add_argument("--skip-e2e-upload", action="store_true", help="Skip live upload through report timing probe")
    args = parser.parse_args()

    asyncio.run(
        run_evaluation(
            queries_path=args.queries,
            api_url=args.api_url.rstrip("/"),
            internal_key=args.internal_key,
            run_e2e=not args.skip_e2e_upload,
        )
    )


if __name__ == "__main__":
    main()
