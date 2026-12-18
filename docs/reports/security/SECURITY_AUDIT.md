# Security Audit Report — The Grandora Hotel

**Audit Date:** 2026-12-16  
**Scope:** Application security verification across authentication, RBAC, Express gateway, SQLite persistence, durable notifications, RAG prompt guardrails, production bundle hygiene, Git history, and Docker configuration.

---

## 1. Security Controls Verified (`PASS`)

| Control | Implementation Details | Verification Evidence |
| :--- | :--- | :--- |
| **ES256 JWKS JWT Verification** | `backend/app/core/auth.py` validates JWT signature, issuer, audience (`authenticated`), expiry, subject, and strict `["ES256", "RS256"]` allowlist via cached JWKS with single-retry rotation; refuses `alg=none`, `jku`/`x5u`, and legacy HS256 secret fallbacks. | `test_security_hardening.py`, `test_auth_rbac.py`, `test_admin_provisioning.py` |
| **Role-Based Access Control (RBAC)** | Strictly inspects authoritative `app_metadata.role` and every `app_metadata.roles` entry; ignores client-writable `user_metadata`; rejects guests with HTTP `403` and missing/invalid JWTs with HTTP `401`. | `test_auth_rbac.py`, `test_audit.py`, `test_security_hardening.py` |
| **Public Registration Anti-Enumeration** | [GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx) routes duplicate signup attempts (`identities: []` / `"already registered"`) identically to neutral `verification-pending` guidance. | `GuestAuthStep5A.test.tsx` |
| **Secure Email & Password Updates** | Enforces `8–72` chars (`upper`, `lower`, `digit`, `symbol`), preserves `#dashboard-email` read-only until Supabase confirmation (`new_email`), and verifies `/auth/confirm` `email_change` OTP callbacks cleanly. | `GuestDashboardStep5B.test.tsx`, `AuthRouting.test.tsx` |
| **Internal API Key Enforcement** | `REQUIRE_API_KEY=true` active in `backend/.env`; `INTERNAL_API_KEY` synced with `backend/.env` `API_KEY` using `hmac.compare_digest()`; Express strips browser-supplied `x-api-key` and injects the server-side key only; `/api/health/knowledge` requires admin + API key. | `Gateway.test.ts`, `test_security_hardening.py`, live `:3011 -> :8011` (`401` direct without key/JWT) |
| **Trusted Proxies, Rate Limits & CORS** | `rate_limit.py` trusts `X-Forwarded-For` solely from `TRUSTED_PROXIES` CIDRs; Express enforces `trust proxy` configuration and explicit CORS origin allowlists (`*` stripped). | `test_security_hardening.py`, `Gateway.test.ts` |
| **Anonymous Chat & Claim Token Isolation** | Anonymous chats bound to `HttpOnly; SameSite=Lax` (`Secure` in prod) `grandora_chat_secret` cookie with CSRF origin checks and `deleted_at` tombstones; anonymous inquiries issue 256-bit SHA-256-hashed single-use `claimToken` (`24h` TTL) bound atomically via verified email + token. | `test_inquiry_claim_step5c.py`, `test_security_hardening.py`, `InquiryClaimStep5C.test.tsx` |
| **SQL Injection, XSS, CSV Formula Injection & Header Safety** | All SQLite queries are parameterized; React escapes DOM rendering; audit CSV export neutralizes `=`, `+`, `-`, `@`, tab/CR leading payloads; `EmailService` strips CR/LF/NUL headers; FastAPI disables `/docs`/`/redoc` in production (`DEBUG=false`) and `SensitiveDataFilter` redacts JWTs/API keys from logs. | `test_audit_health_step6d.py`, `test_email_notifications.py`, `test_security_hardening.py` |
| **Production Bundle & Env Exclusions** | `.gitignore` and `.dockerignore` exclude `.env*` (`!.env.example`), DBs, backups, caches, and build outputs; fresh `frontend/dist/` contains `0` backend keys/secrets. | `test_audit.py`, bundle scan on `frontend/dist/` |

---

## 2. Git History & Credential Rotation Findings

- **Working Tree Tracked Files:** `backend/.env` and `frontend/.env` are untracked and ignored by Git (`frontend/.env.example` placeholder leak fixed previously).
- **Historical Commits (`154879f`, `0c55a60`, `81bfeac`, `e4c066c`):**
  - **Vendor Keys:** `0` vendor prefixes (`AIza...`, `xai-...`, `sb_secret_...`, PEM private keys) exist in Git history.
  - **Legacy Defaults & Sample Data (`PARTIAL` / Pending History Purge Only If Repo Goes Public):** Legacy default strings (`SECRET_KEY`, `API_KEY` — already rotated in live `.env` files) and deleted sample inquiry files (`backend/vector_store/inquiries.db`, `inquiries.json.bak.*`) remain in commit `e4c066c` (deleted in working tree; history was **not** rewritten without explicit approval).
- **Optional Grok Key (`GROK_API_KEY`):** Failed live xAI validation (`HTTP 400`); rotate only if enabling Grok (active Gemini `gemini-flash-latest` is independent).
- **External Hosted Blocker (`MANUAL ACTION REQUIRED`):** On 2026-12-16, live HTTPS requests to `jdhgylaxvtgycftitoxn.supabase.co` failed Cloudflare origin validation (`HTTP 526 Invalid SSL certificate`), preventing live hosted JWKS/Admin verification until resolved in Supabase Dashboard. *(Resolved prior to `2026-12-18`: live JWKS now returns `HTTP 200` with `ES256` key.)*

---

## 3. Step 6B Part 5 Task 3C Final Security Regression (`2026-12-18`)

Executed without modifying application source, credentials, live databases, vector stores, Supabase, SMTP, or Git state:

### 3.1 Security Benchmark & Isolated-DB Regression Counts

| Security Verification Suite | Scope / Environment | Result | Verified Controls |
| :--- | :--- | :---: | :--- |
| **20-Case Live Security Benchmark (`step5_security_probe.py`)** | Live `:3000` (Express) & `:8000` (FastAPI) | **`20 / 20` Passed (`0` Failed)** | Direct `:8000` `X-API-Key` enforcement (`401` missing, `403` wrong); unauthenticated `401` across `10` guest/admin endpoints; `HS256` forged JWT rejection (`401`); unknown `/api/*` JSON `404`; mismatched `Origin` cookie CSRF rejection (`403`); empty inquiry validation (`400`); `nosniff` header |
| **Live CORS & Security Header Check** | Live `:3000` & `:8000` HTTP headers | **Passed (`5 / 5` Probes)** | Both `:3000` and `:8000` send `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`; `:8000` returns `Access-Control-Allow-Origin` only for allowlisted origin (`http://localhost:3000`) and omits it for `https://attacker.evil` |
| **Isolated-DB Backend Security & RBAC Tests (`pytest`)** | Isolated temporary SQLite DBs (`test_security_hardening.py`, `test_auth_rbac.py`, `test_audit.py`, `test_audit_health_step6d.py`, `test_admin_provisioning.py`, `test_inquiry_claim_step5c.py`) | **`49 / 49` Passed (`10.71s`)** | `ES256` JWKS verification, `HS256`/`alg=none`/expired/wrong-aud/issuer rejection, `app_metadata.role` RBAC & `user_metadata` spoof prevention (`403`), cross-account inquiry/claim isolation, audit logging & CSV formula sanitization, redacted logs, API key enforcement |
| **RAG Guardrails, Injection & Chat Isolation (`pytest`)** | Isolated temporary SQLite DBs (`test_rag_assistant_step3.py`, `test_rag_pipeline.py`, `test_chat.py`) | **`21 / 21` Passed (`9.40s`)** | English + multilingual prompt-injection / secret-extraction blocking (`PROMPT_INJECTION_REFUSAL_RESPONSE`), chat session `grandora_chat_secret` ownership isolation, and `deleted_at` tombstone reuse rejection (`410`) |
| **Express Gateway Integration Tests (`Gateway.test.ts`)** | Isolated mock upstream + Vite/Express server (`Vitest`) | **`11 / 11` Passed (`1.99s`)** | Browser `x-api-key` stripping & server injection, CORS allowlist, CSRF origin validation, SSE disconnect abort handling, `502`/`504` error handling |
| **Git Exclusion Check (`git check-ignore`, `git ls-files`)** | Repository working tree & index | **Passed** | `backend/.env`, `frontend/.env`, `backend/data/grandora.db`, and `backend/data/backups` match ignore rules; tracked `git ls-files` includes only `.env.example` placeholder templates |

*(Previously cleaned Git history commit `5d83d24` and subsequent commits remain documented separately in [FINAL_GITHUB_RELEASE_MANIFEST.md](../development/FINAL_GITHUB_RELEASE_MANIFEST.md); live Task 3B regression also verified `DELETE /api/chat/history/{sid}` tombstone blocking `410` and `0` PII/secret exposure.)*

### 3.2 Remaining Security & Operational Limitations

1. **Interactive Production Auth/Email UAT Excluded in Automated Runs:** Live Supabase signup/email-change tokens and SMTP deliveries require interactive mailbox verification (verified manually by owner in Step 2D/1C; deferred in automated regression).
2. **`sessionStorage` Anonymous Claim Tokens:** Pending anonymous inquiry claim tokens stored client-side in `sessionStorage` remain readable to same-origin scripts if an XSS vector were ever introduced (mitigated by React auto-escaping, `nosniff`, `X-Frame-Options: DENY`, short `24h` TTL, single-use SHA-256 server verification, and verified-email matching).
3. **Optional `GROK_API_KEY` & Historical Documentation/Branch Cleanup:** Inactive fallback provider secrets should be rotated if ever enabled; repository publication readiness details remain tracked in [FINAL_GITHUB_RELEASE_MANIFEST.md](../development/FINAL_GITHUB_RELEASE_MANIFEST.md).
4. **No Screen-Reader Audit / Production-Mode TLS Load Test:** Security header and accessibility checks reflect local Express + FastAPI HTTP runtime; production TLS/reverse-proxy termination (`HSTS`, CDN WAF) depends on the target deployment environment.

### 3.3 Read-Only Diagnostic: Deluxe Room Capacity Follow-Up Issue (Found in Task 3B)

- **Observed Symptom:** Follow-up sequence `"What is the Deluxe Room rate per night?"` -> `"How many guests can stay in it?"` returned `UNAVAILABLE_INFO_RESPONSE` without hallucinating, even though Page 3 of [The_Grandora_Hotel_Knowledge_Base.pdf](../../../backend/knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf) (Section `2.1 Room categories`) lists `Deluxe Room`: `28 sq. m. | Max adults: 2 | Max children: 1 | Max guests: 3 | 1 King bed or 2 Twin beds`.
- **Root Cause Verified (`diag_deluxe_followup.py`):**
  1. **Chunk & Table Layout:** Chunk `The_Grandora_Hotel_Knowledge_Base.pdf_p3_c4` (`499` chars) starts with `1.3 ... PENDING CONFIRMATION`, contains Section `2.1` column headers and the full `Deluxe Room` row (with each table cell flattened onto its own newline), and splits mid-`Premium Room` row into `p3_c5` (which omits repeated table headers).
  2. **Contextual Query Dilution (`rag_pipeline.py`):** `build_retrieval_query()` prepended the entire previous turn (`"What is the Deluxe Room rate per night? How many guests can stay in it?"`), injecting `"rate"` and `"night"` tokens absent from `p3_c4` and boosting Page 4 tariff chunks (`p4_c2`, `p4_c3`) and Page 6/7/8 `stay`/`night`/`rate` chunks (`p6_c2` at `0.6058`, `p5_c1` at `0.4539`).
  3. **Follow-Up Sub-Query Anchor Gap (`retriever.py`):** `_extract_subqueries()` split on `?`, leaving Clause 2 as `"How many guests can stay in it"` with `2` normalized domain tokens (`{"guest", "stay"}`). Because `_extract_subqueries()` injects `entity_hints` only when `len(toks) == 1`, Clause 2 received **no `"deluxe"` entity anchor**, so top-4 results returned `[p4_c2, p6_c2, p4_c3, p7_c1]` and excluded `p3_c4`. (By contrast, direct `"What is the maximum occupancy and bed configuration of the Deluxe Room?"` retrieved `p3_c4` cleanly with score `0.7319`.)
- **Proposed Targeted Corrections (Not Implemented During Part 5 Code Freeze):**
  1. In `TheGrandoraRetriever._extract_subqueries()` (`backend/app/rag/retriever.py`), inject leading `entity_hints[:2]` whenever a clause contains **zero non-generic entity nouns** (`not (toks & set(entity_hints))`) rather than restricting anchoring to `len(toks) == 1`, and consider extracting entity nouns rather than copying irrelevant prior predicate terms (`rate`, `night`) in `RAGPipeline.build_retrieval_query()`.
  2. On a planned knowledge-base ingestion update (`document_loader.py` / `vector_store.py`), format PDF table rows into self-contained `"Room category: Deluxe Room | Size: 28 sq. m. | Max adults: 2 | Max children: 1 | Max guests: 3 ..."` records so split table chunks preserve headers and entity labels.

---

## 4. Mandatory Verified Inquiry Auth & Final Security Check (`2026-12-18`)

- **Anonymous Inquiry Closure (`POST /api/inquiries`):** Updated `backend/app/api/inquiries.py` from `get_optional_user` to mandatory `get_current_user` (HTTP `401` on missing/invalid/expired JWT) + server-side `resolve_verified_email_status` (HTTP `403` on unverified email). New inquiries bind directly to `current_user.id` with `claimToken: None` and scoped per-user duplicate checks; Express gateway (`frontend/server.ts`) skips body pre-validation when `Authorization` is omitted so unauthenticated API calls always return `401` from FastAPI. Legacy `/api/inquiries/claim` remains strictly verified-email + SHA-256 single-use token gated for historical walk-in records.
- **Supply Chain & Live Enforcement (`2026-12-18`):** `python -m pip_audit -r backend/requirements.txt` (`No known vulnerabilities found`), `npm --prefix frontend audit` (`found 0 vulnerabilities`), live `POST /api/inquiries` without token returned `HTTP 401` on both `:3000` and `:8000`, `0` `.env`/`DB`/backup files tracked in `git ls-files`. Pending optional cleanup: remove or rotate unused `GROK_API_KEY` before production launch.
