# The Grandora Hotel — Backend API & RAG Engine

FastAPI backend powering **The Grandora Hotel** (Brahmapur / Berhampur, Odisha), including guest & admin inquiry management, Supabase ES256 JWKS authentication & RBAC, async SMTP inquiry notifications, audit logging, and the grounded PDF Retrieval-Augmented Generation (RAG) AI Concierge.

---

## Architecture Overview

- **API Layer (`app/api/`):** `inquiries`, `chat`, `feedback`, `audit`, `health`, and `hotel_info` under `/api/*`.
- **Core Security & Auth (`app/core/`):**
  - `auth.py`: Supabase ES256 JWKS JWT signature verification (`iss`, `aud`, `exp`, `sub`) + trusted `app_metadata.role` RBAC + `SUPABASE_SECRET_KEY` Admin API verification fallback.
  - `security.py`: Constant-time internal `X-API-Key` validation (`REQUIRE_API_KEY`), trusted proxy IP resolution, date/pagination validators, and inquiry name validation.
  - `rate_limit.py`: Sliding-window per-client & user rate limiting.
  - `logging_config.py`: Structured logging with automatic secret/JWT redaction (`SensitiveDataFilter`).
- **Database Layer (`app/db/`):** Thread-safe SQLite (`backend/data/grandora.db`, WAL mode, schema v7) with reentrant write locks, online backup/restore validation, and repositories for `inquiries`, `chat`, `feedback`, and `audit`.
- **RAG Pipeline (`app/rag/`):** Indexes `knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf` (`45` chunks) with `FastLocalEmbedding` (`384` dimensions) into NumPy/JSON vector storage (`backend/vector_store/`). Includes deterministic Unicode, Hindi Devanagari, and Odia script normalization (`multilingual.py`) preserving guest queries and hotel entities, two-stage pre/post-normalization prompt-injection guardrails, and grounded citations (`85`-case deterministic retrieval benchmark passed `85/85`; `8/8` controlled live Hindi/Odia Gemini sample passed).
- **Services (`app/services/`):** `ChatService`, `LLMService` (primary `gemini-3.5-flash-lite` with fallbacks `gemini-flash-lite-latest` and `gemini-3-flash-preview`, plus Grok/OpenAI/deterministic fallback), `KnowledgeService`, and `EmailService` (STARTTLS/SSL SMTP + schema v7 durable `notification_dispatches` deduplication).

---

## Directory Structure

```text
backend/
├── app/
│   ├── __init__.py
│   ├── main.py                 # FastAPI app, lifespan, middleware, and routers
│   ├── api/                    # Route controllers (/api/inquiries, /api/chat, /api/feedback, /api/audit, /api/health, /api/hotel-info)
│   ├── core/                   # config.py, auth.py, security.py, rate_limit.py, logging_config.py
│   ├── db/                     # database.py (SQLite v7) and domain repositories
│   ├── models/                 # Pydantic schemas
│   ├── rag/                    # Document loader/splitter, embeddings, vector store, multilingual normalizer, retriever, prompt & pipeline
│   ├── services/               # chat_service.py, llm_service.py, knowledge_service.py, email_service.py
│   └── utils/                  # pdf_utils.py, response_formatter.py
├── data/                       # Untracked local runtime SQLite DB & backups (grandora.db)
├── knowledge_base/documents/   # Official PDF compendium (The_Grandora_Hotel_Knowledge_Base.pdf)
├── scripts/                    # CLI maintenance scripts (manage_admin.py, migrate_inquiries.py, rebuild_vector_store.py, etc.)
├── tests/                      # Pytest suite (runs against isolated temp SQLite DB via conftest.py)
├── vector_store/               # Generated NumPy embeddings and JSON chunk index
├── .env.example                # Safe environment variable template (no real secrets)
├── Dockerfile
└── requirements.txt
```

---

## Quick Start

### 1. Install Dependencies

```bash
python -m pip install -r backend/requirements.txt
```

### 2. Configure Environment

Copy `backend/.env.example` to `backend/.env` and set required secrets (`API_KEY`, `SUPABASE_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, and optional `SMTP_*` keys).

### 3. Run the Server

From the repository root or `backend/`:

```bash
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### 4. Verify & Test

```bash
python -m compileall -q backend/app backend/scripts
python -m pytest backend/tests/ -v
```

### 5. Utility Scripts

- **Admin Provisioning (`SUPABASE_SECRET_KEY` required):**
  `python backend/scripts/manage_admin.py --help`
- **Database Status & Backups:**
  `python backend/scripts/migrate_inquiries.py status`
  `python backend/scripts/migrate_inquiries.py db-backup`
- **Rebuild Vector Index:**
  `python backend/scripts/rebuild_vector_store.py`

See the root [README.md](../README.md) and [docs/README.md](../docs/README.md) for full architecture, gateway, Supabase, and deployment guides.
