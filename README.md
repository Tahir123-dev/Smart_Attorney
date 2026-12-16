# Smart Attorney — Integrated Legal AI & Marketplace Platform

Smart Attorney combines the **Next.js 16 + MongoDB** client/lawyer/admin platform (auth, 2FA, Bar ID verification, marketplace, appointments, streaming chat, local speech-to-text, legal library) with the **FastAPI + Celery + PostgreSQL (`pgvector`) + Redis** Legal AI Engine (Modules 4.1–4.6).

## Implemented Modules

- **4.1 Document Processing:** PDF/DOCX upload (up to 50 MB), magic-byte validation, OCR guard, hierarchical legal chunking via Celery.
- **4.2 Legal NLP Pipeline:** Extraction of courts, jurisdictions, parties, normalized Pakistani statutes, provisions, dates, and PKR claim amounts.
- **4.3 Hybrid RAG Search:** `pgvector` dense search + PostgreSQL `tsvector` sparse search + Reciprocal Rank Fusion ($1.25\times$ Pakistani binding priority) + Cohere re-ranking.
- **4.4 Multi-Agent Analysis:** LangGraph workflow with Analysis, Research, Drafting, and Critic citation-verification agents.
- **4.5 Court Order Response:** Automated classification of civil/criminal/show-cause/FIR notices, Pakistani court-formatted draft reply generation, citation audit, and `.docx` export.
- **4.6 Explainability Engine:** Deterministic XGBoost outcome alignment classifier + exact `shap.TreeExplainer` top-5 feature attributions and plain-English explanation.
- **4.7 Lawyer Marketplace & Admin Verification:** NextAuth (email/password, Google OAuth, password-reset OTP), onboarding, admin Bar Council verification, lawyer discovery, inquiries, quotes, appointments, and case sharing.
- **4.8 Real-Time Chat & AI Assistant:** SSE streaming P2P messaging, file attachments, `@ai` legal assistant, and local `faster-whisper` STT.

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

Optional API keys can be added to `.env` or `.env.local` (`OPENAI_API_KEY`, `COHERE_API_KEY`, `AI_API_KEY`). Without external API keys, the Python AI backend automatically runs deterministic offline embeddings, drafting, and SHAP explainability.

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
