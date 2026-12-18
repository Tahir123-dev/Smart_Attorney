# Smart Attorney — Hybrid RAG & Latency Evaluation Report

- **Generated:** `2026-12-18T16:11:37.862300+00:00`
- **Corpus Size:** `1975` chunks (`PK STATUTE`: 1475, `PK JUDGMENT`: 3, `IN JUDGMENT`: 146, `UK JUDGMENT`: 351)
- The API used hybrid retrieval. The configured embedding model is gemini-embedding-001.
- **Proposal Objective 2 (`Precision@10 > 0.80`):** **`0.9600` (PASS)**

The default queries were used during tuning. Broad source and keyword matches do not establish legal correctness.

## 1. Retrieval comparison across 25 queries

| Retrieval Mode | Precision@10 | Precision@5 | MRR@10 | Hit@1 | Hit@5 | Hit@10 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Dense Only (`pgvector` HNSW) | 0.9480 | 0.9600 | 1.0000 | 100% | 100% | 100% |
| Sparse Only (PostgreSQL `tsvector`) | 0.8480 | 0.8480 | 0.9457 | 92% | 96% | 100% |
| Hybrid RRF + PK Priority (DB Direct) | 0.9560 | 0.9760 | 1.0000 | 100% | 100% | 100% |
| **Live API search (`/api/v1/search/`)** | 0.9600 | 0.9760 | 1.0000 | 100% | 100% | 100% |

## 1b. Breakdown by Query Type (Live API search)

| Query Subset | Queries | Precision@10 | Precision@5 | MRR@10 | Hit@1 | Hit@10 |
| :--- | :-: | :---: | :---: | :---: | :---: | :---: |
| Statutory / Legal Queries | 15 | 0.9667 | 0.9733 | 1.0000 | 100% | 100% |
| Plain-English Layman Citizen Queries (no Act names) | 8 | 0.9375 | 0.9750 | 1.0000 | 100% | 100% |
| Persuasive Precedents (India / UK) | 2 | 1.0000 | 1.0000 | 1.0000 | 100% | 100% |

## 2. Live API Search Latency (`POST /api/v1/search/`, top_k=10)

| Metric | Latency (ms) |
| :--- | :---: |
| Mean | 1292.0 ms |
| Median (p50) | 1126.4 ms |
| p95 | 1845.8 ms |
| Min / Max | 814.9 ms / 3248.3 ms |

## 3. End-to-End Document Processing Latency (Proposal Objective 6: `< 45s`)

| Check | Measured Result |
| :--- | :--- |
| Extraction / report | EXTRACTED / RUNNING |
| Storage Backend & Encryption | `minio` (AES-256-GCM encrypted: `True`) |
| Upload API Latency | `1988.2 ms` |
| Upload through extraction | 14.17 s |
| Upload through report (under 45 s) | 45.16 s (NOT MET) |
| Extracted Output | `4` chunks, `13` Pakistani legal entities |

## 4. Per-Query Breakdown (Live API search)

| ID | Category | P@10 | P@5 | MRR@10 | Latency | Top-1 Citation |
| :-: | :--- | :---: | :---: | :---: | :---: | :--- |
| Q01 | Constitutional Law | 0.90 | 1.00 | 1.00 | 3248.3 ms | `Constitution of Pakistan 1973, Article 199` |
| Q02 | Criminal Law (Substantive) | 1.00 | 1.00 | 1.00 | 949.0 ms | `Pakistan Penal Code 1860, Section 112–113` |
| Q03 | Civil Procedure | 0.80 | 0.80 | 1.00 | 1455.2 ms | `Code of Civil Procedure 1908, Section 9–10` |
| Q04 | Criminal Procedure | 1.00 | 1.00 | 1.00 | 925.9 ms | `Code of Criminal Procedure 1898, Section 5` |
| Q05 | Law of Evidence | 1.00 | 1.00 | 1.00 | 1514.2 ms | `Qanun-e-Shahadat Order 1984, Article 35–38` |
| Q06 | Equitable Relief | 1.00 | 1.00 | 1.00 | 943.0 ms | `Specific Relief Act 1877, Section 53` |
| Q07 | Property Law | 0.90 | 1.00 | 1.00 | 1051.8 ms | `Transfer of Property Act 1882, Section 57 (Part 4)` |
| Q08 | Anti-Terrorism Law | 1.00 | 1.00 | 1.00 | 1023.4 ms | `Anti-Terrorism Act 1997, Section 11 (Part 2)` |
| Q09 | Succession & Probate | 1.00 | 1.00 | 1.00 | 1568.8 ms | `Succession Act 1925, Section 2 (Part 3)` |
| Q10 | Trust Law | 1.00 | 1.00 | 1.00 | 1612.4 ms | `Trusts Act 1882, Section 23 (Part 1)` |
| Q11 | Banking & Finance Recovery | 1.00 | 1.00 | 1.00 | 1158.5 ms | `Financial Institutions (Recovery of Finances) Ordinance 2001, Section 9 (Part 1)` |
| Q12 | Property Registration | 0.90 | 0.80 | 1.00 | 863.4 ms | `Registration Act 1908, Section 228` |
| Q13 | Sale of Goods | 1.00 | 1.00 | 1.00 | 1035.1 ms | `Sale of Goods Act 1930, Section 13` |
| Q14 | Court Fees | 1.00 | 1.00 | 1.00 | 879.9 ms | `Court Fees Act 1870, Section 8–9` |
| Q15 | Arbitration Law | 1.00 | 1.00 | 1.00 | 1463.4 ms | `Arbitration Act 1940, Section 3–6` |
| Q16 | Layman: Contract Coercion | 1.00 | 1.00 | 1.00 | 1115.9 ms | `Contract Act 1872, Section 11 (Part 3)` |
| Q17 | Layman: Cyber Harassment | 0.80 | 1.00 | 1.00 | 814.9 ms | `Prevention of Electronic Crimes Act 2016, Section 24 (Part 1)` |
| Q18 | Layman: Bounced Cheque | 0.90 | 0.80 | 1.00 | 1074.4 ms | `Negotiable Instruments Act 1881, Section 57–57B` |
| Q19 | Layman: Child Custody | 1.00 | 1.00 | 1.00 | 1126.4 ms | `Guardians and Wards Act 1890, Section 9` |
| Q20 | Layman: Business Partnership | 1.00 | 1.00 | 1.00 | 1259.8 ms | `Partnership Act 1932, Section 44` |
| Q21 | Layman: Tenant Eviction | 1.00 | 1.00 | 1.00 | 1845.8 ms | `Islamabad Rent Restriction Ordinance 2001, Section 17 (Part 1)` |
| Q22 | Layman: Filing Deadline | 0.80 | 1.00 | 1.00 | 1236.5 ms | `Limitation Act 1908, Section 3–4` |
| Q23 | Layman: Divorce & Maintenance | 1.00 | 1.00 | 1.00 | 1631.9 ms | `Muslim Family Laws Ordinance 1961, Section 8–10` |
| Q24 | Persuasive Authority (India) | 1.00 | 1.00 | 1.00 | 1659.8 ms | `1951 AIR 124` |
| Q25 | Persuasive Authority (UK) | 1.00 | 1.00 | 1.00 | 842.4 ms | `[2026] UKSC 23` |
