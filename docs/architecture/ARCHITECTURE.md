# System Architecture — The Grandora Hotel

## 1. High-Level Topology

```
Browser (React 19 SPA + Tailwind CSS v4 + Supabase JS Client)
   │  HTTPS / Bearer JWT (ES256) / HttpOnly grandora_chat_secret cookie
   ▼
Express API Gateway & Web Server (Node 22, :3000)
   ├── Serves Vite static bundle (`dist/`) in production or Vite middleware in dev
   ├── Enforces JSON /api/* 404 & 405, CSRF Origin checks, X-Forwarded-For sanitization
   ├── Injects server-only `X-API-Key` (`INTERNAL_API_KEY`) on all FastAPI calls
   └── Zero-buffering SSE proxy + disconnect cancellation
          │  Private internal HTTP (`http://127.0.0.1:8000` or `http://backend:8000`)
          ▼
FastAPI Backend (Python 3.11+, :8000 — private expose in Docker)
   ├── Security Middleware (`REQUIRE_API_KEY=true`, CORS allowlist, 1 MiB body limit, log secret redaction)
   ├── Auth Layer (`ES256` JWKS signature verification, `app_metadata.role` RBAC, `SUPABASE_SECRET_KEY` fallback)
   ├── Business & API Layer (`inquiries`, `chat`, `feedback`, `audit`, `health`, `hotel_info`)
   ├── RAG Pipeline (`TheGrandoraHotelKnowledgeBase.pdf` -> `FastLocalEmbedding` 384D -> `TheGrandoraVectorStore` -> `TheGrandoraRetriever` -> `LLMService` Gemini/Grok/OpenAI/Fallback)
   ├── Async Email Service (`EmailService` STARTTLS/SSL + durable `notification_dispatches` dedup)
   └── Persistence (`SQLite WAL` schema v7 `backend/data/grandora.db` + NumPy/JSON vector index `backend/vector_store/`)
```

---

## 2. Key Architectural Decisions

1. **Separated Storage Layers:** Operational relational state (inquiries, chat sessions/messages, feedback, audit logs, notification dispatches, schema migrations) resides strictly in ACID **SQLite (`backend/data/grandora.db`)**, completely decoupled from ephemeral/rebuildable **Vector Store** artifacts (`backend/vector_store/`).
2. **Defense-in-Depth Gateway & Backend:** Express (`frontend/server.ts`) acts as the sole public HTTP entry point, keeping private LLM keys (`GEMINI_API_KEY`, `GROK_API_KEY`), `SUPABASE_SECRET_KEY`, SMTP secrets, and `API_KEY` isolated on the server, while FastAPI independently verifies `X-API-Key` and cryptographic Supabase ES256 JWTs on every protected call.
3. **Strict Anti-Hallucination RAG Design:** The AI Concierge indexes `The_Grandora_Hotel_Knowledge_Base.pdf` cleanly (`45` chunks), dampens boilerplate terms, treats retrieved chunks and history inside prompt delimiters strictly as untrusted data, and returns a deterministic unavailable notice whenever similarity checks find zero grounded excerpts.
4. **Inquiry Workflow vs Confirmed Bookings:** No payment processor or PMS inventory is connected; public and logged-in inquiries generate `GRD-XXXXXX` references explicitly marked `Pending Confirmation` for written Front Desk confirmation.
