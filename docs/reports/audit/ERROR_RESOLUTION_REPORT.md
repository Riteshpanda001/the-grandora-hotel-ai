# Error Resolution Report — The Grandora Hotel

**Date:** 2026-12-16  
**Scope:** Complete catalog of previously resolved errors (verified intact) and newly identified defects resolved during the final 12-phase audit.

---

## 1. Newly Discovered & Resolved Errors (Latest Audit)

| ID | Category | Defect Description | Root Cause | Implemented Solution | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ERR-01** | Backend Email / Concurrency | Concurrent `PATCH /api/inquiries/{reference_id}` status updates could send duplicate emails; notification deduplication was lost on server restart. | `inquiries.py` read `previous_status` outside `repo.update()` lock and stored dedup keys only in an in-memory Python `set()`. | Added SQLite schema **v7** (`notification_dispatches` table after backup `grandora.db.bak.1797398018`), atomic `InquiryRepository.update_with_previous()` inside `BEGIN IMMEDIATE`, and durable `INSERT OR IGNORE` reservations in [email_service.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/app/services/email_service.py). | `test_durable_dedup_survives_restart_and_concurrent_updates_send_once` (`PASS`, 6 threads) |
| **ERR-02** | Auth Privacy | Public registration revealed existing accounts (`"An account with this email already exists..."`). | `GuestAuthModal.tsx` branched on `"user already registered"` and `identities.length === 0` with an explicit duplicate-account error. | Routed duplicate responses cleanly to neutral `verification-pending` guidance in [GuestAuthModal.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/GuestAuthModal.tsx). | Updated `GuestAuthStep5A.test.tsx` (`PASS`) |
| **ERR-03** | Account Security | Signed-in guests had no mechanism to request verified email address changes. | Secure email change (`updateEmail`) was deferred from Step 5D, and `verifyOtp` omitted `'email_change'`. | Added `updateEmail()`, `email_change` OTP handling, `authLinkNotice` callback rendering, and **Change Email Address** (`New Sign-In Email`) UI in [GuestDashboard.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/GuestDashboard.tsx). | `GuestDashboardStep5B.test.tsx` (`PASS`) |
| **ERR-04** | Time-Sensitive Tests | Hardcoded December 2026 dates (`2026-12-15`, `2026-12-12`) expired when system clock reached `2026-12-16`. | Static test strings in `test_auth_rbac.py` and `HotelWebsiteStep4.test.tsx` conflicted with past-date rejection and 24h claim TTL pruning. | Replaced static dates with dynamic future UTC offsets in [test_auth_rbac.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/tests/test_auth_rbac.py) and `new Date().toISOString()` in [HotelWebsiteStep4.test.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/test/HotelWebsiteStep4.test.tsx). | Verified in `pytest` (`120/120`) and `vitest` (`72/72`) (`PASS`) |
| **ERR-05** | Docker Prod Networking | `docker-compose.yml` exposed FastAPI port `8000` publicly and omitted Docker bridge IPs from `TRUSTED_PROXIES`; `ci.yml` referenced stale `LLM_PROVIDER: mock`. | Default `ports: "8000:8000"` bypassed the Express gateway and prevented accurate `X-Forwarded-For` rate limiting inside Docker networking. | Changed `backend` to internal `expose: ["8000"]`, added Docker private CIDRs to `TRUSTED_PROXIES`, added `TRUST_PROXY` pass-through in [docker-compose.yml](file:///d:/PROJECTS/The%20Grandora%20Hotel/docker-compose.yml), and added `pip check` + `compileall` to [ci.yml](file:///d:/PROJECTS/The%20Grandora%20Hotel/.github/workflows/ci.yml). | Validated config & tests (`PASS`) |
| **ERR-06** | Email Header & SSL Safety | Missing guest inquiry acknowledgement, status-change email notifications, CR/LF stripping, and SMTP port `465` SSL support. | `EmailService` only implemented management creation alerts on STARTTLS port `587`. | Implemented guest acknowledgements, duplicate-safe status-change emails, `_sanitize_header_text()`, and `smtplib.SMTP_SSL` for port `465`. | `test_email_notifications.py` (`4/4` `PASS`) |

---

## 2. Previously Resolved Errors Verified Intact

| Stage | Summary of Prior Resolution | Current Status |
| :--- | :--- | :--- |
| **Steps 1–2 (Cleanup & Gateway)** | `.gitignore`/`.dockerignore` hardening; `GET /api/feedback/summary`; JSON `404`/`405` on `/api/*`; `INTERNAL_API_KEY` server injection (`REQUIRE_API_KEY=true`); cookie/CSRF/SSE fixes. | **PASS** (Verified via `Gateway.test.ts` + live `:3011 -> :8011` smoke probe) |
| **Step 3 (RAG & Streaming)** | Empty-choice/delta SSE guards; event-loop `Semaphore`; TF-IDF atomic rebuild (`45` chunks, `384`D); `.gitkeep` exclusion; multi-session cookie/user isolation & tombstones; `preferred_language` allowlist. | **PASS** (Verified via `test_runtime_rag_fixes.py`, `test_rag_assistant_step3.py`, `AiAssistantDrawer.test.tsx`) |
| **Steps 4–5 (Website & Guest Portal)** | `Asia/Kolkata` timezone validation; Unicode names; 200-guest events; protected `/dashboard`/`/login`/`/register`; open-redirect defense; atomic SHA-256 `claimToken` (`24h` TTL). | **PASS** (Verified via `HotelWebsiteStep4`, `AuthRouting`, `GuestAuthStep5A`, `GuestDashboardStep5B`, `InquiryClaimStep5C`) |
| **Steps 6A–6D (Admin Console)** | Server-side inquiry pagination (`X-Total-Count`); Feedback & 6 Analytics charts; Knowledge Base readiness & concurrent rebuild lock; Read-only Audit Logs + formula-safe CSV export; System Health. | **PASS** (Verified via `AdminDashboardStep6A`–`6D` + backend test suites) |
| **Steps 7A–7B (Configuration & Auth)** | Separated `SUPABASE_SECRET_KEY` (`sb_secret_`) from app `SECRET_KEY`; synced `API_KEY`/`INTERNAL_API_KEY`; switched `LLM_PROVIDER=gemini` (`gemini-flash-latest`); enforced `8–72` char password complexity. | **PASS (Code)** / **MANUAL ACTION REQUIRED** (Hosted Supabase `HTTP 526` origin SSL & external SMTP creds) |

---

## 3. External / Unresolved Environment Blockers (Not Code Defects)

1. **Hosted Supabase SSL (`HTTP 526 Invalid SSL certificate`):** Observed live against `jdhgylaxvtgycftitoxn.supabase.co` on 2026-12-16 across JWKS, `/auth/v1/settings`, and Admin API (`manage_admin.py list`).
2. **Unconfigured SMTP Secrets (`backend/.env`):** `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_ADMIN_EMAIL` are intentionally blank until supplied by operator (avoiding invalid Gmail `535 BadCredentials`).
3. **Invalid Optional `GROK_API_KEY` & Transient Gemini `503`:** xAI `GROK_API_KEY` fails live validation (`400`); active Gemini `gemini-flash-latest` experienced a transient `503 UNAVAILABLE` capacity spike on one live probe.
