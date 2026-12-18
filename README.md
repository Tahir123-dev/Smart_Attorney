# Smart Attorney — Integrated Legal AI & Marketplace Platform

Smart Attorney combines the **Next.js 16 + MongoDB** client/lawyer/admin platform (auth, 2FA, Bar ID verification, marketplace, appointments, streaming chat, local speech-to-text, legal library) with the **FastAPI + Celery + PostgreSQL (`pgvector`) + Redis** Legal AI Engine (Modules 4.1–4.6).

## Implemented Modules

- **4.1 Document Processing:** PDF/DOCX upload (up to 50 MiB), magic-byte validation, a readable-text check, hierarchical legal chunking via Celery.
- **4.2 Legal NLP Pipeline:** Rule-based extraction of courts, jurisdictions, parties, normalized Pakistani statutes, provisions, dates, and PKR claim amounts.
- **4.3 Hybrid RAG Search** combines PostgreSQL BM25 keyword ranking with optional pgvector semantic search, reciprocal rank fusion, a 1.25× Pakistan priority weight and optional Cohere reranking.
- **4.4 Multi-Agent Analysis** accepts either an extracted document or a written case description up to 25,000 characters. LangGraph runs analysis, research, drafting and citation checks. Model drafts can be rewritten twice. An unmatched reference triggers a review warning.
- **4.5 Court Order Response:** Automated classification of civil/criminal/show-cause/FIR notices, Pakistani court-formatted draft reply generation, citation audit, and `.docx` export.
- **4.6 Explainability Engine** uses XGBoost and SHAP to illustrate five contributions to a document score. The model trains on synthetic rows and cannot predict court outcomes.
- **4.7 Lawyer Marketplace & Admin Verification:** NextAuth (email/password, Google OAuth, password-reset OTP), onboarding, admin Bar Council verification, lawyer discovery, inquiries, quotes, appointments and consent-based sharing of a completed report with one approved lawyer or firm.
- **4.8 Real-Time Chat & AI Assistant:** SSE streams with Redis Pub/Sub notifications across servers, MongoDB message history, file attachments, `@ai` legal assistant, and local `faster-whisper` STT.

## Run with Docker Compose (Recommended)

```bash
docker compose up --build -d
```

Services started:
- **Frontend (Next.js 16):** `http://localhost:3000`
- **AI Backend (FastAPI):** `http://localhost:8000` (Swagger docs at `http://localhost:8000/docs`)
- **Celery Worker:** Async document ingestion & LangGraph analysis
- **MongoDB:** `localhost:27017`
- **PostgreSQL (`pgvector`):** `localhost:5432` (auto-creates tables and seeds legal corpus on startup)
- **Redis:** `localhost:6379`

Docker Compose sets CHAT_REDIS_URL for the Next.js service. When running more than one frontend, point each instance at the same Redis service. Redis carries channel IDs and change notifications. The browser fetches message content through the authorized conversation route. The existing local stream and five-second polling remain available during a Redis outage.

### Working with case reports

- Upload a readable PDF or DOCX, or type the case facts. A scan with no readable text needs OCR before uploading. The app records a failure reason when extraction cannot proceed.
- A completed report may still need citation review. A citation match means a recognized reference appears in the retrieved sources. A qualified lawyer still needs to check its relevance, the interpretation and any deadlines.
- **Send full report** creates a separate snapshot in the selected professional’s inbox, including the submitted facts. Check sensitive details first. Both the client and approved recipient can download the copy. Removing the original document does not revoke an existing copy.
- The backend adds a nullable failure_reason column at startup. Rebuild the frontend, backend and Celery worker together after updating the code.

### Search and evaluation

Configure provider keys in .env.local only if you intend to use those providers. Without keys, the system uses PostgreSQL keyword retrieval and template drafting. The embedding API returns 503 when no semantic vector is available. To add the full processed corpus to the small startup seed, run the following from the repository root with the backend Python dependencies and the intended database configured.

~~~bash
python scripts/ingest_corpus.py --allow-offline-fallback
python evaluation/eval_rag.py
~~~

The ingestion flag permits keyword-only indexing if an embedding provider is unavailable. With a configured key the script sends corpus text to the provider and can fill missing vectors. The evaluation writes its JSON and Markdown results under evaluation/ and includes one synthetic upload through report completion. Use a test environment. The 25 bundled queries have been used for tuning and the relevance rules are broad. Independent queries and expert labels are needed to estimate general performance.

## Running Tests

### Frontend Tests, Lint & Build
```bash
npm install
npm test
npm run lint
npm run build
```

### Python Backend Tests (`pytest`)
```bash
cd backend
pytest
```
(Also runnable inside Docker via `docker compose exec backend pytest`.)
