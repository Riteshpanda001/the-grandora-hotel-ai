# The Grandora Hotel — Full-Stack Web Platform & RAG AI Concierge

## 1. Project Overview

**The Grandora Hotel** full-stack web platform presents official property information, five room categories, dining services, facilities, guest policies, an interactive reservation inquiry workflow, and a grounded Retrieval-Augmented Generation (RAG) AI Hotel Information Assistant.

- **Property Address:** Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India
- **Front Desk Phone (24 Hours):** `9692229676`
- **Email:** `thegrandorahotel@gmail.com`

---

## 2. Project Objectives

1. Provide guests with verified, grounded property information backed by an official PDF knowledge base.
2. Prevent AI hallucinations by strictly restricting concierge responses to verified hotel documentation.
3. Support a reliable, ACID-compliant reservation inquiry workflow (clearly distinguished from confirmed bookings).
4. Isolate relational operational persistence (SQLite) from vector search storage while maintaining production security headers, rate limiting, and input validation.

---

## 3. Main Features

- **Hotel Showcase Website:** Hero, Property Overview, 5 Room Categories with multi-night rate estimator, Dining, Facilities, Filterable Lightbox Gallery, Guest Policies & Transit Guide, and Reservation Inquiry form.
- **Grounded RAG AI Concierge:** Streaming SSE responses, source citations with page numbers, prompt-injection neutralization, timeout/retry guards, copy & thumbs-up/down feedback, stop-generating control, retry support, and persistent session history.
- **Guest & Admin Portals (Supabase Auth RBAC):** Preserved Supabase authentication, Guest Dashboard (`/dashboard`), and Admin Inquiry Management Console (`/admin`) with filtering, sorting, pagination, staff assignment, and internal notes.
- **Legal & SEO Pages:** Draft Privacy Policy (`/privacy-policy`), Terms & Conditions (`/terms`), Reservation Inquiry Policy (`/inquiry-policy`), Custom 404 page (`/404`), Schema.org JSON-LD `Hotel` markup, `robots.txt`, and `sitemap.xml`.

---

## 4. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend UI** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Lucide Icons, Motion |
| **API Proxy / Web Server** | Node.js 22, Express 4 |
| **Backend API** | Python 3.11+, FastAPI, Pydantic v2, Uvicorn |
| **Generative AI & RAG** | Google Gen AI (`google-genai`), OpenAI-compatible SDK (Grok / OpenAI), `pypdf`, NumPy, Scikit-learn TF-IDF / SentenceTransformers |
| **Persistence** | SQLite 3 (WAL mode) with versioned migrations (`backend/data/grandora.db`) + NumPy/JSON vector index (`backend/vector_store/`) |
| **Authentication** | Supabase Auth (`@supabase/supabase-js`, PyJWT cryptographic verification) |
| **Testing & CI** | Pytest, Vitest, React Testing Library, GitHub Actions, Docker & Docker Compose |

---

## 5. System Architecture

```
Browser (React SPA)
   │
   │ HTTP / SSE / Bearer JWT
   ▼
Express Proxy Server (:3000)
   ├── Serves static Vite bundle (production) or Vite dev middleware
   ├── Security headers, request timeouts, JSON body limit (1 MiB)
   └── Proxies /api/* ──────────────────────────────────────────┐
                                                                ▼
                                                  FastAPI Backend (:8000)
                                                    ├── Rate Limiter & Security Middleware
                                                    ├── Auth RBAC (Supabase JWT verification)
                                                    ├── Inquiries / Feedback / Health APIs
                                                    ├── RAG Chat & SSE Streaming APIs
                                                    ├── SQLite DB (backend/data/grandora.db)
                                                    └── Vector Store (backend/vector_store/)
```

---

## 6. RAG Pipeline Architecture

1. **Document Ingestion:** `DocumentLoader` reads `backend/knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf` via `pypdf` and repairs PDF font artifacts (`■` -> `INR `).
2. **Preprocessing & Splitting:** `DocumentProcessor` normalizes whitespace and computes SHA-256 content hashes; `RecursiveCharacterTextSplitter` segments pages into 500-character overlapping chunks (`overlap=100`).
3. **Vector Indexing:** `TheGrandoraVectorStore` stores normalized L2 embeddings (`grandora_embeddings.npy`) and metadata (`grandora_index.json`) atomically with deduplication and corruption recovery.
4. **Hybrid Retrieval:** `TheGrandoraRetriever` applies Unicode NFKC/indic-digit normalization, Devanagari & Odia phonetic transliteration, and bilingual hospitality mapping via `backend/app/rag/multilingual.py` (supporting English, Hindi Devanagari/Romanized, Odia script/Romanized, and mixed Hinglish queries without altering the 45-chunk vector store), then ranks chunks via cosine similarity + lexical term overlap filtered against `SIMILARITY_THRESHOLD`.
5. **Grounded Generation & Guardrails:** Security guardrails run both before and after query normalization so translated jailbreaks cannot bypass refusal filters. If zero relevant chunks match, the pipeline immediately returns the exact unavailable-knowledge notice without calling an LLM. Otherwise, sanitized prompts preserving the guest's original query text invoke `LLMService` (primary `gemini-3.5-flash-lite` with failovers `gemini-flash-lite-latest` and `gemini-3-flash-preview`, plus Grok/OpenAI/safe fallback) with concurrency semaphores, timeouts, and exponential backoff retries. Across a `97`-case deterministic benchmark (`rag_eval_dataset.json`), `78/78` supported queries retrieved expected KB facts/pages (`100%`) and `19/19` unsupported/injection cases refused safely; separated controlled live Hindi/Odia Gemini spot checks passed `8/8`.

---

## 7. Project Folder Structure

```
.
├── .github/workflows/ci.yml      # GitHub Actions CI pipeline
├── docker-compose.yml            # Multi-service production orchestration
├── docs/                         # Architecture, setup guides, management & historical reports
│   ├── README.md                 # Documentation index (current vs historical)
│   ├── architecture/             # System & API documentation
│   ├── guides/                   # Deployment, Supabase, SMTP, and backup/restore guides
│   ├── management/               # Property & legal draft approval tracker
│   └── reports/                  # Historical development, audit, security & testing reports
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   ├── app/
│   │   ├── main.py               # FastAPI app, CORS, security headers, size limits
│   │   ├── api/                  # audit, chat, inquiries, feedback, health, hotel_info
│   │   ├── core/                 # config, auth (RBAC), rate_limit, logging, security
│   │   ├── db/                   # database.py (migrations/backups), inquiry, chat, feedback, audit repos
│   │   ├── models/               # Pydantic validation schemas
│   │   ├── rag/                  # loader, processor, splitter, embeddings, vector_store, retriever, prompt, pipeline
│   │   ├── services/             # chat_service, llm_service, knowledge_service, email_service
│   │   └── utils/                # pdf_utils, response_formatter
│   ├── data/                     # Authoritative SQLite database & backups (gitignored)
│   ├── knowledge_base/documents/ # Official hotel PDF compendium
│   ├── vector_store/             # Persisted embeddings & index metadata
│   ├── scripts/                  # ingest_documents.py, rebuild_vector_store.py, manage_admin.py, migrate_inquiries.py
│   └── tests/                    # Pytest integration, RBAC, security & RAG test suites
└── frontend/
    ├── Dockerfile
    ├── package.json              # grandora-hotel
    ├── server.ts                 # Express API proxy & static/Vite server
    ├── tsconfig.server.json      # Server TypeScript build config
    ├── vite.config.ts            # Vite bundler & chunk splitting
    ├── vitest.config.ts          # Vitest JSdom config
    ├── public/                   # robots.txt, sitemap.xml, favicon, logo assets
    ├── server/knowledgeBase.ts   # Static hotel-info fallback snapshot
    └── src/
        ├── App.tsx               # Lazy-loaded routes & layout shell
        ├── components/
        │   ├── admin/            # AdminDashboard & 5 management sections
        │   ├── guest/            # GuestDashboard
        │   ├── auth/             # GuestAuthModal, AdminLoginPage, ProtectedRoute, AdminProtectedRoute
        │   ├── hotel/            # Hero, About, Rooms, Facilities, Dining, Gallery, Policies, Contact, LegalPages
        │   ├── assistant/        # AiAssistantDrawer (RAG Concierge UI)
        │   ├── layout/           # Navbar, Footer
        │   └── common/           # ResilientImage, CookieNotice
        ├── context/              # Preserved AuthContext
        ├── hooks/                # useDocumentMeta SEO hook
        ├── lib/                  # supabase client, redirect helpers, inquiry validation & pending claims
        ├── types/                # TypeScript domain & auth interfaces
        └── test/                 # Vitest + React Testing Library suites
```

---

## 8. Database Architecture

SQLite (`backend/data/grandora.db`) runs in **WAL mode** with per-connection foreign-key enforcement (`PRAGMA foreign_keys=ON`) and versioned migrations (`schema_migrations`, current **v7**):

- `inquiries`: Guest inquiries, check-in/out dates, `user_id` ownership, hashed single-use `claim_token_hash`, status, staff assignment, and timestamps.
- `feedback`: Persistent AI Concierge ratings (`1–5`), session/message references, and comments.
- `chat_sessions`: Session metadata with configurable TTL (`CHAT_SESSION_TTL_MINUTES`), `user_id` ownership, `anon_token_hash`, and `deleted_at` tombstones.
- `chat_messages`: Bounded turn-by-turn messages cascading on session delete.
- `audit_logs`: Read-only operational trail for inquiry mutations, feedback, backups, and KB reindexing.
- `notification_dispatches`: Durable restart-safe deduplication keys for inquiry acknowledgement and status-change emails.

---

## 9. API Documentation

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Proxy & backend liveness + vector store summary |
| `GET` | `/api/ready` | Public | Readiness probe verifying SQLite + vector store |
| `GET` | `/api/hotel-info` | Public | Verified hotel overview, rooms, dining, facilities, policies |
| `POST` | `/api/chat` | Public / Optional JWT | Non-streaming grounded AI Concierge reply |
| `POST` | `/api/chat/stream` | Public / Optional JWT | SSE streaming AI Concierge response |
| `GET/DELETE` | `/api/chat/history/{session_id}` | Session Owner / Admin | Retrieve or clear conversation history |
| `GET` | `/api/chat/sessions` | Authenticated | List guest's active chat sessions |
| `POST` | `/api/feedback` | Public / Optional JWT | Submit AI response rating (persisted to SQLite) |
| `GET` | `/api/feedback` | Admin Only | Retrieve guest feedback entries |
| `POST` | `/api/inquiries` | Verified-Email JWT (`401`/`403`) | Submit reservation/event inquiry linked to guest account (rate-limited, deduplicated) |
| `GET` | `/api/inquiries/my` | Authenticated | Retrieve guest's own inquiries |
| `GET` | `/api/inquiries` | Admin Only | Search, filter, sort & paginate all inquiries |
| `GET` | `/api/inquiries/stats` | Admin Only | Inquiry counts by status |
| `PATCH/DELETE` | `/api/inquiries/{ref}` | Admin Only | Update inquiry status/notes/staff or delete |

Interactive OpenAPI docs are available on the backend at `http://localhost:8000/docs`.

---

## 10. Installation Instructions

### Backend Setup

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

### Frontend Setup

```bash
cd frontend
npm ci
cp .env.example .env
```

---

## 11. Environment Variable Configuration

Never commit `.env` files to version control. Configure placeholders from `.env.example`:

- **Backend (`backend/.env`):** `ENVIRONMENT`, `SECRET_KEY`, `API_KEY`, `REQUIRE_API_KEY=true`, `CORS_ORIGINS`, `TRUSTED_PROXIES`, `SUPABASE_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE=authenticated`, `SUPABASE_JWT_ALGORITHM=ES256`, `SUPABASE_SECRET_KEY`, `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_FALLBACK_MODELS=["gemini-flash-lite-latest","gemini-3-flash-preview"]`, `RATE_LIMIT_*`, and optional `SMTP_*` mail settings.
- **Frontend (`frontend/.env`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `INTERNAL_API_KEY` (matching backend `API_KEY`), `TRUST_PROXY`, `FASTAPI_URL`, `BACKEND_URL`, `PORT`. Do **not** place LLM keys, `INTERNAL_API_KEY`, or `SUPABASE_SECRET_KEY` in `VITE_*` variables.

---

## 12. Knowledge Base Setup

To ingest or rebuild the vector index from `backend/knowledge_base/documents/`:

```bash
python backend/scripts/ingest_documents.py
# or force clean rebuild:
python backend/scripts/rebuild_vector_store.py
```

---

## 13. Local Development & Production Commands

### Local Development
```bash
# Terminal 1 — FastAPI Backend
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2 — Express + Vite Dev Server
cd frontend
npm run dev
```

### Production Build & Start (Local)
```bash
cd frontend
npm run build        # Builds Vite dist/ and compiles server.ts -> dist-server/server.js
npm run start        # Runs node dist-server/server.js
```

---

## 14. Docker Setup

Ensure `backend/.env` and `frontend/.env` are populated, then build and run:

```bash
docker compose --env-file ./frontend/.env up --build -d
```

Database files (`/app/data`) and vector store indexes (`/app/vector_store`) are mounted on named volumes (`grandora_data`, `grandora_vector_store`) so data survives container restarts.

Database backup & restore CLI:
```bash
python backend/scripts/migrate_inquiries.py status
python backend/scripts/migrate_inquiries.py db-backup
python backend/scripts/migrate_inquiries.py db-restore <backup_path>
```

---

## 15. Testing Commands

```bash
# Backend Pytest suite (uses isolated temporary SQLite DB)
python -m pytest backend/tests/ -v

# Frontend TypeScript, Vitest suite & production build
cd frontend
npm run lint
npm test
npm run build
```

---

## 16. Security Considerations

- Explicit `CORS_ORIGINS` allowlist (no wildcard `*` combined with credentials).
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS in production).
- Sliding-window rate limiting on `/api/chat*`, `/api/inquiries`, and `/api/feedback`.
- 1 MiB request payload size limits across Express and FastAPI.
- Automatic secret/token redaction in backend log filters (`SensitiveDataFilter`).
- Parameterized SQLite queries throughout.
- Supabase service-role key, JWT secret, SMTP credentials, and LLM API keys remain strictly server-side.

---

## 17. Known Limitations & Draft Content

- Legal pages (`/privacy-policy`, `/terms`, `/inquiry-policy`) and hotel pricing/rates are marked **DRAFT** pending written approval by hotel management.
- Online payment and real-time room inventory confirmation are intentionally not implemented; all inquiries require Front Desk follow-up.
- Rate limiting and response caching are in-memory per process; multi-replica horizontal scaling should replace them with Redis.

---

## 18. Documentation & Audit Guides

- **Documentation Index:** [docs/README.md](./docs/README.md) (distinguishes current guides/architecture from historical milestone reports)
- **Current Architecture & Guides:** [ARCHITECTURE.md](./docs/architecture/ARCHITECTURE.md), [API_DOCUMENTATION.md](./docs/architecture/API_DOCUMENTATION.md), [DEPLOYMENT_GUIDE.md](./docs/guides/DEPLOYMENT_GUIDE.md), [SUPABASE_SETUP_GUIDE.md](./docs/guides/SUPABASE_SETUP_GUIDE.md), [EMAIL_SETUP_GUIDE.md](./docs/guides/EMAIL_SETUP_GUIDE.md), [BACKUP_RESTORE_GUIDE.md](./docs/guides/BACKUP_RESTORE_GUIDE.md)
- **Management Approval Tracker:** [HOTEL_MANAGEMENT_APPROVAL.md](./docs/management/HOTEL_MANAGEMENT_APPROVAL.md)
- **Audit, Verification & Release Reports:** [FINAL_PROJECT_AUDIT_REPORT.md](./docs/reports/audit/FINAL_PROJECT_AUDIT_REPORT.md), [STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md](./docs/reports/audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md), [FINAL_GITHUB_RELEASE_MANIFEST.md](./docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md), [STEP6C_MANUAL_UAT_REPORT.md](./docs/reports/testing/STEP6C_MANUAL_UAT_REPORT.md), [FINAL_MANUAL_UAT_CHECKLIST.md](./docs/reports/testing/FINAL_MANUAL_UAT_CHECKLIST.md), [MULTILINGUAL_RAG_VERIFICATION_REPORT.md](./docs/reports/testing/MULTILINGUAL_RAG_VERIFICATION_REPORT.md), [SECURITY_AUDIT.md](./docs/reports/security/SECURITY_AUDIT.md), [TEST_REPORT.md](./docs/reports/testing/TEST_REPORT.md)
