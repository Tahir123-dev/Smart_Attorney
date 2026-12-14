# Security Policy

## Secrets & Environment Variables

- Never commit `.env`, `.env.local`, API keys (`AI_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `COHERE_API_KEY`), database credentials (`MONGODB_URI`, `DATABASE_URL`), or OAuth/SMTP/Telegram secrets.
- Always copy `env.example.txt` or `backend/.env.example` into your local untracked `.env.local` / `.env` files.
- `.gitignore` excludes all `.env*` files (except `*.example`), `*.pem`, `*.key`, `data/`, and local virtual environments.

## Built-in Application Protections

- **Upload Validation:** File size cap (`50 MB`), MIME & magic-byte verification (`%PDF`, `PK\x03\x04`), and rejection of encrypted/corrupted PDFs in `backend/app/core/security.py`.
- **Prompt Injection Defense:** User-submitted legal text is isolated inside XML boundaries (`<user_submitted_brief>`, `<user_submitted_order>`) before LLM calls.
- **Anti-Hallucination Citation Guard:** `LegalAgentSystem` and `CourtOrderService` verify citations against the retrieved legal corpus and quarantine unverified citations.
- **Auth & 2FA:** NextAuth session checks on `/api/ai-backend/*` proxies, email OTP, TOTP 2FA, and Admin Bar-ID verification.
