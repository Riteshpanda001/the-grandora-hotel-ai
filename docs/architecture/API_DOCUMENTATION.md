# API Documentation — The Grandora Hotel

**Gateway Entry Point:** Express Server (`http://127.0.0.1:3000`) -> Internal FastAPI (`http://127.0.0.1:8000` / `http://backend:8000`)  
**Authentication Headers:**
- User/Admin Auth: `Authorization: Bearer <supabase_jwt>` (ES256 JWKS verified)
- Gateway-to-Backend Internal Key: `X-API-Key` injected server-side by Express (`INTERNAL_API_KEY` matching backend `API_KEY` when `REQUIRE_API_KEY=true`). Browsers must never send `X-API-Key`; Express strips untrusted client `x-api-key` headers.
- Anonymous Chat Ownership Cookie: `HttpOnly; SameSite=Lax` cookie `grandora_chat_secret` (scoped to `Path=/api`, with CSRF origin enforcement on `/api/chat*` and `/api/feedback`).

---

## 1. Public & Health Endpoints

| Method | Path | Auth Required | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | None (`verify_api_key` on backend) | Minimal liveness check; `embedding_provider` & `llm_provider` redacted (`null`) |
| `GET` | `/api/ready` | None (`verify_api_key` on backend) | Checks SQLite connection, schema version (`7`), and loaded vector index (`45` chunks) (`200` / `503`) |
| `GET` | `/api/hotel-info` | None (`verify_api_key` on backend) | Official hotel overview, 5 room categories, dining, facilities, policies, FAQ (Express falls back to static `HOTEL_KNOWLEDGE_BASE` if backend unavailable) |

---

## 2. AI Concierge & Feedback Endpoints

| Method | Path | Auth Required | Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/chat` | Optional JWT or `grandora_chat_secret` cookie | Rate-limited (`X-RateLimit-*`); issues `grandora_chat_secret` cookie on new anonymous sessions; validates `preferred_language` allowlist (`English`, `Hindi`, `Odia`); normalizes Devanagari/Odia retrieval queries safely; `410` on deleted/expired sessions |
| `POST` | `/api/chat/stream` | Optional JWT or `grandora_chat_secret` cookie | Zero-buffering SSE (`meta`, `sources`, `chunk`, `done`, `error`); disconnection cancels upstream generation cleanly |
| `GET` | `/api/chat/sessions` | JWT **or** `grandora_chat_secret` cookie (`401` if neither) | Paginated (`limit`, `offset`, `X-Total-Count`) summaries for owner only |
| `GET` | `/api/chat/history/{sessionId}` | Owner JWT **or** matching `grandora_chat_secret` cookie (`401`/`403`/`410`) | Restores persisted messages and source citations |
| `DELETE` | `/api/chat/history/{sessionId}` | Owner JWT **or** matching `grandora_chat_secret` cookie (`204`/`401`/`403`/`410`) | Soft-deletes with tombstone (`deleted_at`) preventing session resurrection |
| `POST` | `/api/feedback` | Session ownership check if session exists (`401`/`403`) | Upserts/deduplicates `(session_id, message_id)` rating (`1–5`) & optional comment |

---

## 3. Guest Inquiry & Claim Endpoints

| Method | Path | Auth Required | Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/inquiries` | Verified-email JWT (`401`/`403`) | Validates Unicode names, email/phone, `Asia/Kolkata` dates, `90`-night max stay, and category occupancy (`3`/`4`/`20`/`200`). Rejects anonymous submissions (`401`) and unverified emails (`403`); links inquiries directly to `current_user.id` (`claimToken: null`). Rate-limited (`HTTP 429`). |
| `GET` | `/api/inquiries/my` | Guest/Admin JWT (`401`) | Lists strictly `user_id == current_user.id` records (sanitized; omits `adminNotes`/`assignedStaff`) |
| `POST` | `/api/inquiries/claim` | Verified-email JWT (`401`/`403`) | Atomically binds unowned inquiry (`referenceId` + `claimToken`) within `24h` TTL |
| `GET` | `/api/inquiries/{referenceId}` | Owner JWT or Admin JWT (`401`/`403`/`404`) | Returns guest-sanitized record to owner or full record to admin |

---

## 4. Administrator-Only Endpoints (`app_metadata.role = "admin"`, `401`/`403`)

| Method | Path | Notes |
| :--- | :--- | :--- |
| `GET` | `/api/inquiries` | Server-paginated (`limit`, `offset`, `X-Total-Count`), searchable, filterable by `status`, `room`, `inquiryType`, `dateFrom`, `dateTo` |
| `GET` | `/api/inquiries/stats` | Total, pending, contacted, confirmed, and archived inquiry counts |
| `GET` | `/api/inquiries/analytics` | Full-database status/room/type distributions and daily trends (`dateFrom`/`dateTo` validated `422`) |
| `PATCH` | `/api/inquiries/{referenceId}` | Updates `status`, `adminNotes`, `assignedStaff`; atomically notifies guest via SMTP only on actual status change |
| `DELETE` | `/api/inquiries/{referenceId}` | Deletes inquiry record with audit logging |
| `GET` | `/api/feedback` | Paginated admin feedback list (`rating`, `dateFrom`, `dateTo`, privacy-redacted IDs) |
| `GET` | `/api/feedback/summary` | Total, positive, negative, neutral, satisfaction %, rating breakdown, and daily trends |
| `GET` | `/api/health/knowledge` | Protected RAG readiness, document metadata (filenames only), chunk count, embedding/LLM config, sanitized last index error |
| `POST` | `/api/health/knowledge/reindex` | Concurrency-locked safe KB vector rebuild (`409` if already running); retains prior working index on failure |
| `POST` | `/api/health/knowledge/test-retrieval` | Safe KB retrieval test returning matched chunk titles, pages, and similarity scores |
| `GET` | `/api/audit/logs` | Read-only paginated audit logs (`action`, `dateFrom`, `dateTo`, `search`) |
| `GET` | `/api/audit/logs/export` | Sanitized CSV export neutralizing spreadsheet formula prefixes (`=`, `+`, `-`, `@`, tab/CR) |

---

## 5. Unknown `/api/*` & Gateway Errors
- Unknown path under `/api/*`: `404 JSON` (`{"error": "API endpoint not found."}` — never falls back to SPA `index.html`)
- Disallowed method on known `/api/*` path: `405 JSON` with `Allow` header
- Upstream unreachable: `502 JSON`; Upstream timeout: `504 JSON`
