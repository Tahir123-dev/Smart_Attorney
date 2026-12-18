# Smart Attorney — Hybrid RAG & Latency Evaluation Report

- **Generated:** `2026-12-18T13:08:59.114437+00:00`
- **Corpus Size:** `1975` chunks (`PK STATUTE`: 1475, `PK JUDGMENT`: 3, `IN JUDGMENT`: 146, `UK JUDGMENT`: 351)
- **Embedding Model:** `gemini-embedding-001` (`1536` dims) + PostgreSQL `pgvector` HNSW + `tsvector` GIN
- **Proposal Objective 2 (`Precision@10 > 0.80`):** **`0.9320` (PASS)**

## 1. Retrieval Ablation Summary (25 Curated Legal Queries)

| Retrieval Mode | Precision@10 | Precision@5 | MRR@10 | Hit@1 | Hit@5 | Hit@10 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Dense Only (`pgvector` HNSW) | 0.9480 | 0.9600 | 1.0000 | 100% | 100% | 100% |
| Sparse Only (PostgreSQL `tsvector`) | 0.6040 | 0.6160 | 0.6763 | 56% | 84% | 88% |
| Hybrid RRF + PK Priority (DB Direct) | 0.9320 | 0.9440 | 0.9800 | 96% | 100% | 100% |
| **Live API Hybrid RAG (`/api/v1/search/`)** | 0.9320 | 0.9440 | 0.9800 | 96% | 100% | 100% |

## 1b. Breakdown by Query Type (Live API Hybrid RAG)

| Query Subset | Queries | Precision@10 | Precision@5 | MRR@10 | Hit@1 | Hit@10 |
| :--- | :-: | :---: | :---: | :---: | :---: | :---: |
| Statutory / Legal Queries | 15 | 0.9533 | 0.9733 | 1.0000 | 100% | 100% |
| Plain-English Layman Citizen Queries (no Act names) | 8 | 0.8750 | 0.8750 | 0.9375 | 88% | 100% |
| Persuasive Precedents (India / UK) | 2 | 1.0000 | 1.0000 | 1.0000 | 100% | 100% |

## 2. Live API Search Latency (`POST /api/v1/search/`, top_k=10)

| Metric | Latency (ms) |
| :--- | :---: |
| Mean | 1172.5 ms |
| Median (p50) | 1088.4 ms |
| p95 | 1644.4 ms |
| Min / Max | 790.7 ms / 1667.4 ms |

## 3. End-to-End Document Processing Latency (Proposal Objective 6: `< 45s`)

| Check | Measured Result |
| :--- | :--- |
| Pipeline Status | `EXTRACTED` |
| Storage Backend & Encryption | `minio` (AES-256-GCM encrypted: `True`) |
| Upload API Latency | `377.3 ms` |
| Full Upload → MinIO → Celery Decrypt → Chunk & NER | **`9.2 s`** (Target `< 45s`: **PASS**) |
| Extracted Output | `4` chunks, `13` Pakistani legal entities |

## 4. Per-Query Breakdown (Live API Hybrid RAG)

| ID | Category | P@10 | P@5 | MRR@10 | Latency | Top-1 Citation |
| :-: | :--- | :---: | :---: | :---: | :---: | :--- |
| Q01 | Constitutional Law | 1.00 | 1.00 | 1.00 | 1262.5 ms | `Constitution of Pakistan 1973, Article 6–7` |
| Q02 | Criminal Law (Substantive) | 1.00 | 1.00 | 1.00 | 1051.6 ms | `Pakistan Penal Code 1860, Section 112–113` |
| Q03 | Civil Procedure | 0.80 | 1.00 | 1.00 | 1090.5 ms | `Code of Civil Procedure 1908, Section 9–10` |
| Q04 | Criminal Procedure | 0.90 | 0.80 | 1.00 | 1304.3 ms | `Code of Criminal Procedure 1898, Section 5` |
| Q05 | Law of Evidence | 1.00 | 1.00 | 1.00 | 1061.4 ms | `Qanun-e-Shahadat Order 1984, Article 35–38` |
| Q06 | Equitable Relief | 1.00 | 1.00 | 1.00 | 842.1 ms | `Specific Relief Act 1877, Section 4–8` |
| Q07 | Property Law | 0.90 | 1.00 | 1.00 | 1177.1 ms | `Transfer of Property Act 1882, Section 57 (Part 4)` |
| Q08 | Anti-Terrorism Law | 1.00 | 1.00 | 1.00 | 969.9 ms | `Anti-Terrorism Act 1997, Section 11 (Part 2)` |
| Q09 | Succession & Probate | 1.00 | 1.00 | 1.00 | 931.4 ms | `Succession Act 1925, Section 55–157` |
| Q10 | Trust Law | 1.00 | 1.00 | 1.00 | 1667.4 ms | `Trusts Act 1882, Section 23 (Part 1)` |
| Q11 | Banking & Finance Recovery | 1.00 | 1.00 | 1.00 | 1088.9 ms | `Financial Institutions (Recovery of Finances) Ordinance 2001, Section 9 (Part 1)` |
| Q12 | Property Registration | 0.80 | 0.80 | 1.00 | 911.2 ms | `Registration Act 1908, Section 3–56` |
| Q13 | Sale of Goods | 1.00 | 1.00 | 1.00 | 824.2 ms | `Sale of Goods Act 1930, Section 13` |
| Q14 | Court Fees | 0.90 | 1.00 | 1.00 | 1088.4 ms | `Court Fees Act 1870, Section 8–9` |
| Q15 | Arbitration Law | 1.00 | 1.00 | 1.00 | 1052.9 ms | `Arbitration Act 1940, Section 3–6` |
| Q16 | Layman: Contract Coercion | 1.00 | 1.00 | 1.00 | 1543.1 ms | `Contract Act 1872, Section 20–22` |
| Q17 | Layman: Cyber Harassment | 0.90 | 0.80 | 1.00 | 896.4 ms | `Prevention of Electronic Crimes Act 2016, Section 24 (Part 1)` |
| Q18 | Layman: Bounced Cheque | 0.60 | 0.60 | 0.50 | 1377.8 ms | `Sale of Goods Act 1930, Section 54` |
| Q19 | Layman: Child Custody | 0.90 | 1.00 | 1.00 | 823.0 ms | `Guardians and Wards Act 1890, Section 12` |
| Q20 | Layman: Business Partnership | 1.00 | 1.00 | 1.00 | 1598.1 ms | `Partnership Act 1932, Section 44` |
| Q21 | Layman: Tenant Eviction | 1.00 | 1.00 | 1.00 | 1591.2 ms | `Islamabad Rent Restriction Ordinance 2001, Section 17 (Part 1)` |
| Q22 | Layman: Filing Deadline | 0.60 | 0.60 | 1.00 | 1644.0 ms | `Limitation Act 1908, Section 12` |
| Q23 | Layman: Divorce & Maintenance | 1.00 | 1.00 | 1.00 | 1080.5 ms | `Family Courts Act 1964, Section 7 (Part 4)` |
| Q24 | Persuasive Authority (India) | 1.00 | 1.00 | 1.00 | 1644.4 ms | `1951 AIR 124` |
| Q25 | Persuasive Authority (UK) | 1.00 | 1.00 | 1.00 | 790.7 ms | `[2026] UKSC 23` |
