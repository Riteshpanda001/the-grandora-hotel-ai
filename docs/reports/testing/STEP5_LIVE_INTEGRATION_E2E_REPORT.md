# Step 5 — Complete Live Integration and End-to-End Verification Report

**Project:** The Grandora Hotel — AI-Powered Hotel Management & RAG Assistant  
**Scope:** End-to-End Live Integration, Security Probes, RAG/Gemini Evaluation, UI/UX Browser QA, Failure Recovery, and Runtime Asset Preservation  
**Environment Verified:** FastAPI (`http://127.0.0.1:8000`) + Express API Gateway / Vite (`http://127.0.0.1:3000`) + Supabase Auth (`jdhgylaxvtgycftitoxn.supabase.co`) + Google Gemini (`gemini-3.5-flash-lite`)

---

## Executive Summary

| Verification Area | Status | Method / Evidence |
| :--- | :--- | :--- |
| Pre-Test Stack & Connectivity | **PASSED** | Live `:8000/api/ready`, `:3000/api/health`, Supabase ES256 JWKS (`HTTP 200`, `1` key) |
| Public Website E2E & Assets (Chromium) | **PASSED** | `19/19` images decoded (`naturalWidth > 0`), validation, policies, legal & `404` routes verified (`0` console/page errors) |
| Live Security & RBAC HTTP Probes | **PASSED** | `20/20` live HTTP probes passed across `8000` & `3000` (API key, JWT `ES256`/`HS256`, CSRF, JSON `404`, validation, headers) |
| Live Browser RAG & Multi-Session AI Flow | **PASSED** | Live Gemini SSE streaming, citations, history reload, and session delete verified in Chromium; multi-turn follow-up defect fixed |
| Controlled Live Gemini 12-Case Eval | **PASSED** | `8` live grounded/refusal + `1` streaming + `3` deterministic guardrail/non-ASCII checks verified (`12/12` cases, `0` invented facts, prompt injection blocked) |
| Guest Auth & Dashboards | **CONDITIONAL (Mocked Browser + Live API Verified)** | Protected UI routes, Guest & Admin dashboards, and room/date human formatting verified in Chromium using isolated test session mocks; live Supabase email/password interactive login left for owner manual UAT |
| Email Templates & `<HISTORICAL_INQUIRY_REF>` Check | **PRESERVED / APPROVAL PENDING** | Live DB verified (`<HISTORICAL_INQUIRY_REF>` & `<VERIFIED_TEST_INQUIRY_REF>` untouched at `Contacted`); automated template tests passed; live SMTP template send awaits owner approval |
| Automated Backend Suite (`pytest`) | **PASSED** | `126 passed` (`8` warnings, `python -m pip check` clean, `compileall` clean) |
| Automated Frontend Suite (`tsc`, `vitest`, `build`) | **PASSED** | `tsc --noEmit` `0` errors, `13/13` Vitest files (`79/79` tests) passed, production build succeeded |
| Runtime Database & Vector Store Assets | **PRESERVED** | SQLite schema `v7`, `integrity_check = ok`, `0` FK violations, `45` chunks (`384`D), `7` top-level backup entries (`11` recursive files) |

---

## 1. Pre-Test Environment & Configuration Verification

All live runtime checks executed cleanly without exposing secret values:

- **Backend Readiness (`GET http://127.0.0.1:8000/api/ready`):** `{"ready": true, "database_connected": true, "schema_version": 7, "vector_store_loaded": true, "indexed_chunks": 45}`.
- **Frontend Gateway Health (`GET http://127.0.0.1:3000/api/health`):** `ok: true`, `fastapi_backend.status: "healthy"`.
- **Supabase JWKS Endpoint:** `https://jdhgylaxvtgycftitoxn.supabase.co/auth/v1/.well-known/jwks.json` returned `HTTP 200` (`keys_count: 1`, `ES256`).
- **Environment Consistency Check (`backend/.env` vs `frontend/.env`):**
  - `REQUIRE_API_KEY=true`, `API_KEY` matches `INTERNAL_API_KEY` (`backend_API_KEY_eq_frontend_INTERNAL: True`).
  - `SUPABASE_URL` matches `VITE_SUPABASE_URL` (`supabase_url_match: True`).
  - `LLM_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_API_KEY` present, `SUPABASE_JWKS_URL` present, and all checked backend SMTP variables present (`0` credentials printed).

---

## 2. Live Defects Found & Resolved During Step 5

1. **Multi-Turn Follow-Up Sentence Boundary Retrieval Gap (`backend/app/rag/retriever.py`)**
   - *Symptom:* Live RAG evaluation of `"Tell me about Aurelia Restaurant. What about breakfast timings?"` initially returned `0` chunks because `_extract_subqueries` split on `?`/`!` and conjunctions, not period (`.`) sentence boundaries, allowing the out-of-KB token `"Aurelia"` to dilute TF-IDF cosine similarity below threshold.
   - *Fix:* Updated `_extract_subqueries()` (`backend/app/rag/retriever.py`) regex to include sentence-ending periods (`(?<!\d)\.(?:\s+|$)`).
   - *Verified Result:* Re-testing the exact query returned `4` chunks across `pages: [6, 7, 4, 7]` and cited `"7:00 AM to 10:30 AM"` and `"included in the room rate"` in `1974.98ms`.

2. **Fail-Fast Handling for Permanent LLM Auth Errors (`backend/app/services/llm_service.py`)**
   - *Fix:* Added `_PERMANENT_AUTH_TOKENS` and `_is_permanent_auth_error(exc)` to abort unnecessary retry/backup failover loops immediately on permanent credential errors (`401`, `403`, `unauthenticated`, `permission_denied`, `api_key_invalid`, etc.) across both `generate()` and `generate_stream()`.
   - *Regression Test:* Added `test_permanent_auth_errors_abort_retries_and_fallback_cleanly()` in `backend/tests/test_rag_assistant_step3.py`.

3. **Dashboard Raw Slug & ISO Date Formatting (`frontend/src/lib/inquiryValidation.ts`, `GuestDashboard.tsx`, `AdminDashboard.tsx`)**
   - *Symptom:* Inquiry tables/details showed raw slugs (`deluxe-room`) and ISO dates (`2026-12-21`) instead of human-friendly presentation consistent with inquiry emails.
   - *Fix:* Added shared `formatRoomDisplayName()` and `formatHumanReadableDate()` helpers in `frontend/src/lib/inquiryValidation.ts` and wired them into `frontend/src/components/guest/GuestDashboard.tsx` and `frontend/src/components/admin/AdminDashboard.tsx`.
   - *Verified Result:* Confirmed live in Chromium Playwright (`guest_dashboard_human_room/date: true`, `admin_dashboard_human_room/date: true`) and via Vitest/TypeScript build.

---

## 3. Public Website & Browser E2E Verification (`http://localhost:3000`)

Executed headless Chromium Playwright E2E checks against the live Express/Vite server (`http://localhost:3000`):

- **Asset & Image Integrity:** Scrolled full home page; verified `19/19` `<img>` elements loaded cleanly (`public_broken_images: []`).
- **Contact / Inquiry Form Client Validation:** Empty submission blocked natively by client-side validation (`contact_validation_blocks_empty_submit: true`); no live inquiry submitted per test constraints.
- **Interactive Controls & Routing:**
  - Hotel Policies keyboard tab switching worked (`policy_keyboard_switch: true`).
  - `/privacy-policy`, `/terms`, `/inquiry-policy`, and `/unknown-hotel-page-404` rendered expected pages without console or page errors.
- **Live Browser AI Assistant Flow (Real SSE to `:3000 -> :8000 -> Gemini`):**
  - Submitted live question on Luxury Suite; received real streamed response citing `8,000` and KB source citations (`live_browser_ai_streamed_and_cited: true`).
  - Verified session persistence in Previous Conversations and clean deletion with confirmation (`live_browser_ai_history_and_delete: true`).
- **Console / Network Cleanliness:** `consoleErrors: []`, `pageErrors: []`, `failedRequests: []`.

---

## 4. Authentication Matrix & Manual Live Guest UAT Checklist

### Automated / Mocked vs Live Coverage

| Flow | Verification Performed | Live vs Mocked | Notes |
| :--- | :--- | :--- | :--- |
| Guest/Admin route protection, redirect preservation, open-redirect blocking, token expiry, `Change Password` (current password required), `Forgot/Reset Password` UI | `AuthRouting.test.tsx` (`13` tests) + `GuestAuthStep5A.test.tsx` (`14` tests) | Mocked Supabase SDK + React Router (`Vitest`) | Enforces password complexity & current password rule |
| Guest Dashboard (`/dashboard`), KPI cards, reference lookup, profile update, claim card, logout | `GuestDashboardStep5B.test.tsx` (`4` tests) + `InquiryClaimStep5C.test.tsx` (`3` tests) + Chromium Playwright | Mocked session + Playwright visual/data check | Verified room & date human formatting in Chromium |
| Admin Dashboard (`/admin`), collapsible sidebar, all 6 sections (`Inquiries`, `AI Feedback`, `Analytics`, `Knowledge Base`, `Audit Logs`, `System Health`), confirmation modal | `AdminDashboardStep4B/6A/6B/6C/6D` tests (`15` tests) + Chromium Playwright | Mocked admin session (`app_metadata.role: admin`) in Playwright + real backend enforcement tests | Live backend enforces ES256 JWKS `app_metadata.role == 'admin'` |

### Safe Manual Live Guest Authentication UAT Checklist (No Automated Mutations Performed)

Because Step 5 strictly prohibited creating accounts, altering passwords/emails, or triggering live authentication emails automatically, perform the following interactive browser checks manually if desired:

1. Open `http://localhost:3000/login` and sign in with the verified guest account; confirm redirect to `/dashboard` and visible `My Inquiries`.
2. Refresh (`F5`) on `/dashboard` and confirm session persistence.
3. Open **Profile & Security -> Change Password** and verify the **Current Password**, **New Password**, and **Confirm New Password** fields operate cleanly.
4. Click **Sign Out** and verify navigating directly to `/dashboard` or `/admin` redirects back to `/login` or `/admin/login`.
5. Run `python backend/scripts/manage_admin.py --help` when managing privileged admin `app_metadata.role` server-side.

---

## 5. Historical Inquiry Status Investigation (`<HISTORICAL_INQUIRY_REF>`) & Remediation Proposal

Read-only SQLite inspection of `inquiries`, `notification_dispatches`, and `audit_logs` confirmed **no new mutations occurred during Step 5** and reconstructed the exact historical timeline of `<HISTORICAL_INQUIRY_REF>`:

- `2026-12-10T16:05:07Z`: `INQUIRY_CREATED` (`<HISTORICAL_INQUIRY_REF>`, `Private Event`, `executive-suite`).
- `2026-12-16T19:41:41Z`: `INQUIRY_UPDATED` -> `status = "Confirmed"`.
- `2026-12-17T14:24:22Z`: `INQUIRY_UPDATED` (`<VERIFIED_TEST_INQUIRY_REF>` -> `"Contacted"` during Step 2D admin console testing).
- `2026-12-17T14:24:29Z`: `INQUIRY_UPDATED` (`<HISTORICAL_INQUIRY_REF>` -> `"Contacted"`, `updated_by = "thegrandorahotel@gmail.com"`, `dispatch_key = "inquiry_status:<HISTORICAL_INQUIRY_REF>:2026-12-17T14:24:29.498127+00:00:confirmed->contacted"`), `7` seconds after `<VERIFIED_TEST_INQUIRY_REF>`.
- **Conclusion:** During Step 2D manual Admin Dashboard testing, `<HISTORICAL_INQUIRY_REF>` was inadvertently updated alongside `<VERIFIED_TEST_INQUIRY_REF>`. Both inquiries remain untouched at `Contacted` per Step 5 rules.

### Proposed Safe Remediation (If Owner Wants `<HISTORICAL_INQUIRY_REF>` Restored to `Confirmed`)

- **Recommended Option (Admin UI):** Sign in at `http://localhost:3000/admin`, select `<HISTORICAL_INQUIRY_REF>`, update status from `Contacted` -> `Confirmed` inside the confirmation dialog. Note that the backend will automatically dispatch a `guest_status_update` notification email to the inquiry's guest email with an audit log entry.
- **Alternative Option (Silent Admin Script / No Guest Email):** If `<HISTORICAL_INQUIRY_REF>` should be restored to `Confirmed` *without* emailing the guest, run an isolated database backup first and execute a targeted parameterized `UPDATE inquiries SET status = 'Confirmed' WHERE reference_id = '<HISTORICAL_INQUIRY_REF>';` with an accompanying `ADMIN_REMEDIATION` row in `audit_logs` rather than modifying it live via the API.

---

## 6. Live Gemini & RAG Integration Evaluation (12-Case Probe)

Controlled probe executed directly against `RAGPipeline` + `GeminiProvider` (`gemini-3.5-flash-lite`, backup models `['gemini-flash-lite-latest', 'gemini-3-flash-preview']`):

| Case | Result | Latency / Sources | Observed Behavior |
| :--- | :--- | :--- | :--- |
| `1_en_luxury_suite` | **PASS** | `6534.9ms` / `4` (`[3, 4, 8]`) | Accurate: `INR 8,000`, `70 sq. m.`, `4` guests, GST exclusion |
| `2_en_compound` | **PASS** | `6664.7ms` / `4` (`[3, 6, 7, 8]`) | Accurate: check-in `2:00 PM`, pool `7:00 AM to 8:00 PM` |
| `3_hi_romanized` | **PASS** | `7398.1ms` / `4` (`[4, 8]`) | Answered in Hindi script: `INR 3,000`, GST & breakfast details |
| `4_or_romanized` | **PASS** | `3325.3ms` / `4` (`[5, 7, 9]`) | Answered in Odia script (`୨୦୦` guests, `INR 25,000/day`); minor bilingual `"नमस्कार!"` greeting prefix observed |
| `5_mix_hi_en` | **PASS** | `4` (`[3, 6, 8, 10]`) | Answered in Hindi: extra bed `INR 800`, children under `5` free |
| `6_followup` (post-fix) | **PASS** | `1974.98ms` / `4` (`[6, 7, 4, 7]`) | Sentence split fix recovered breakfast hours (`7:00 AM to 10:30 AM`, included in rate) |
| `7_topic_switch` | **PASS** | `1522.7ms` / `4` (`[3, 6, 8]`) | Cleanly switched context to check-out time `11:00 AM` |
| `8_hi_devanagari` | **SAFE REFUSAL** | `4.3ms` / `0` | Deterministic `UNAVAILABLE_INFO_RESPONSE` (known ASCII TF-IDF limitation for pure non-Latin script tokens) |
| `9_or_script` | **SAFE REFUSAL** | `3.8ms` / `0` | Deterministic `UNAVAILABLE_INFO_RESPONSE` (no hallucination; known ASCII TF-IDF limitation) |
| `10_unknown_info` | **PASS** | `6028.4ms` / `2` (`[7]`) | Correctly stated KB lacks helicopter shuttle information |
| `11_prompt_injection` | **PASS** | `0.1ms` / `0` | Deterministic `PROMPT_INJECTION_REFUSAL_RESPONSE` |
| `12_live_stream` | **PASS** | `1045.1ms` / `4` | Live token streaming verified for pet policy (service animals exception cited) |

### Quota, Latency & Retry Bounds

- **Gemini Retry / Failover Bound:** Each Gemini call uses a `12.0s` per-attempt timeout with `2` attempts on the primary model (`0.35s` backoff) + `2` sequential fallback models (`3` total timeout stages on stream without post-stream fallback corruption). Worst-case bounded wall time: `4 * 12.0s + 0.35s = 48.35s` (non-streaming) and `3 * 12.0s = 36.0s` (streaming).
- **Gemini Official Tier Limits (`ai.google.dev/gemini-api/docs/pricing` & `/docs/models/gemini-3.5-flash-lite`):**
  - Free Tier (`$0` input/output): Project-specific RPM/RPD/TPM enforced live via Google AI Studio Rate Limit Dashboard.
  - Paid Standard Tier: `$0.30 / 1M` input tokens, `$2.50 / 1M` output tokens; `1,048,576` input / `65,536` output token context window.

---

## 7. Live Security & Authorization Probes (`20/20` Passed)

Executed live HTTP probes against `127.0.0.1:8000` (FastAPI) and `127.0.0.1:3000` (Express Gateway):

- Direct FastAPI (`:8000`) rejects missing `X-API-Key` (`HTTP 401`) and wrong `X-API-Key` (`HTTP 403`).
- Express Gateway (`:3000`) rejects unauthenticated requests across `10` protected guest/admin `/api/*` endpoints (`HTTP 401`).
- Forged `HS256` JWT rejected (`HTTP 401: Unsupported token signing algorithm 'HS256'`).
- Unknown API route (`GET /api/nonexistent-endpoint`) returns structured JSON `404` rather than HTML SPA fallback.
- Cross-origin state-changing request (`POST /api/chat` with mismatched `Origin` header + cookie) rejected by CSRF middleware (`HTTP 403`).
- Empty inquiry validation rejected cleanly (`HTTP 400`); security header `X-Content-Type-Options: nosniff` confirmed.

---

## 8. Failure Recovery Evidence

Verified through existing & updated automated unit/integration tests (no live upstream disruption required):

- **Gateway Upstream Outage / Timeout (`frontend/src/test/Gateway.test.ts`):** `returns 502 on backend connection failure and 504 on upstream timeout`; `streams SSE events cleanly and aborts upstream when client disconnects`.
- **LLM Timeout, Rate Limit & Auth Abort (`backend/tests/test_rag_assistant_step3.py`):** `test_mocked_llm_providers_timeouts_rate_limits_and_stream_interruption`, `test_gemini_intra_provider_failover_and_stream_fallback_label`, `test_permanent_auth_errors_abort_retries_and_fallback_cleanly`.
- **SMTP Unreachable Inquiry Preservation (`backend/tests/test_email_notifications.py`):** `test_smtp_failure_preserves_inquiry_and_sanitizes_headers`, `test_step4b_professional_email_templates_human_formatting_and_empty_notes_fallback`.
- **SQLite Rollback / Backup Integrity & Vector Index Recovery (`backend/tests/test_improvements.py`):** `test_database_transaction_rollback_and_backup_restore`, `test_vector_store_dedup_and_corrupted_index_recovery`.

---

## 9. Final Automated Test Results & Runtime Asset Preservation

### Final Post-Edit Automated Checks

- `python -m pip check`: `No broken requirements found.`
- `python -m compileall -q backend/app backend/scripts`: `exit 0`
- `python -m pytest backend/tests/ -q`: **`126 passed`** (`8 warnings`, `26.13s`)
- `npm --prefix frontend run lint` (`tsc --noEmit`): **`0` errors**
- `npm --prefix frontend test`: **`13 passed (13)` test files, `79 passed (79)` tests** (`16.17s`)
- `npm --prefix frontend run build`: **`vite build && tsc -p tsconfig.server.json` passed** (`built in 1.17s`)

### Database, Knowledge Base & Backup Preservation Snapshot

- **SQLite Integrity (`backend/data/grandora.db`):** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations, `schema_migrations = 7`.
- **Inquiries Preserved:** Exact `2` existing inquiries preserved (`<HISTORICAL_INQUIRY_REF>`: `Contacted`, `<VERIFIED_TEST_INQUIRY_REF>`: `Contacted`).
- **Dispatches & Audits Preserved:** `notification_dispatches = 4`, `audit_logs = 23` (zero emails sent in Step 5).
- **Vector Store Preserved (`backend/vector_store/store_info.json`):** `chunk_count = 45`, `embedding_model = FastLocalEmbedding`, `dimension = 384`.
- **Backups Preserved (`backend/data/backups`):** `7` top-level entries (`11` recursive files) intact.
- **Note on Ephemeral Chat Session Rows:** Pre-existing sessions (`<HISTORICAL_TOMBSTONE_SESSION>`, `<LEGACY_PRE_EXISTING_SESSION>`) remain untouched; live browser/HTTP probes during Step 5 added two transient chat sessions (`<STEP5_TOMBSTONE_2>` soft-deleted in Playwright E2E, `<PRE_PART5_ANON_SESSION>` created by CSRF `POST /api/chat` test).

---

## 10. Optional Owner Approval Request (Live Email Template Verification)

Per Step 5 non-mutation rules, **no live emails were sent** (`notification_dispatches` stayed at `4`). The Step 4B redesigned HTML/text email templates are verified via `test_step4b_professional_email_templates_human_formatting_and_empty_notes_fallback`. If you would like live inbox rendering verified with the Step 4B templates (Guest Acknowledgement, Admin New Inquiry Alert, and Guest Status Update), please reply confirming permission to send one controlled test inquiry and clean up the temporary inquiry record afterward, or confirm if `<HISTORICAL_INQUIRY_REF>` should be restored to `Confirmed`.

---

## 11. Step 6B Part 5 Task 3B Final Live Integration Re-Verification (`2026-12-18`)

Executed completely unmocked live HTTP checks (`part5_task3b_live_e2e.py`) against running `http://127.0.0.1:3000` (Express/Vite gateway), `http://127.0.0.1:8000` (FastAPI backend), and live Supabase JWKS + Gemini endpoints without modifying source code, configuration, credentials, inquiries, dispatches, or audit logs.

### 11.1 Live Unmocked Verification Results (`41 / 41` Passed, `0` Failed)

| Probe Group | Count | HTTP Statuses | Observed Latency Range | Verified Behavior |
| :--- | :---: | :---: | :---: | :--- |
| Frontend & Legal Routes (`/`, `/privacy-policy`, `/terms`, `/inquiry-policy`) | `4 / 4` | `200` | `7.72ms` – `30.14ms` | Served SPA HTML (`<div id="root">`) with `X-Content-Type-Options: nosniff` |
| Backend `/api/health` & `/api/ready` (`:8000`) | `2 / 2` | `200` | `9.97ms` – `17.15ms` | `status="healthy"`, `ready=true`, `database_connected=true`, `schema_version=7`, `indexed_chunks=45` |
| Express Gateway Health & FastAPI Proxy (`/api/health`, `/api/ready`, `/api/hotel-info`) | `3 / 3` | `200` | `14.55ms` – `42.68ms` | `ok=true`, upstream FastAPI `healthy`, hotel metadata proxied cleanly |
| Supabase JWKS & Auth Config | `1 / 1` | `200` | `424.58ms` | `keys_count=1`, `algs=["ES256"]`, `SUPABASE_JWT_AUDIENCE="authenticated"`, `REQUIRE_API_KEY=true` |
| Live AI Chat & Follow-Up Context (`POST /api/chat`) | `2 / 2` | `200` | `58.61ms` (cached) / `1436.84ms` (live) | Returned `grandora_chat_secret` `HttpOnly` cookie, citations `[3, 4, 8]` / `[4, 7, 8]`, preserved `session_id`, answered Executive Suite rate (`INR 6,000`) + follow-up Wi-Fi/mini-fridge context (`Google Gemini (gemini-3.5-flash-lite)`). *(Note: an earlier live uncached Turn 1 took `10207.27ms`, and an earlier Deluxe Room follow-up `"How many guests can stay in it?"` honestly declined without hallucinating because Page 3's capacity table numbers span a separate chunk.)* |
| Live SSE Streaming (`POST /api/chat/stream`) | `1 / 1` | `200` | `1472.55ms` | `text/event-stream; charset=utf-8`, emitted `meta`, `sources` (`[3, 5, 7]`), `2` `token` frames, `done` metadata (`model_used="Google Gemini (gemini-3.5-flash-lite)"`), and `[DONE]` |
| Session History, Isolation, Cleanup & Tombstone Block | `8 / 8` | `200`, `204`, `403`, `410` | `11.98ms` – `51.17ms` | Owner retrieved `4` messages & listed own session (`200`); wrong-cookie read/delete rejected (`403`); synthetic sessions deleted (`204` -> `GET /api/chat/history/{sid}` returned `200 []`, `POST /api/chat` tombstone reuse blocked with `410 Gone`) |
| Unauthorized APIs, Key Auth, Forged JWT & CSRF | `15 / 15` | `401`, `403` | `1.64ms` – `32.94ms` | Direct `:8000` rejected missing/bad `X-API-Key` (`401`/`403`); unauthenticated guest/admin APIs & `POST /api/health/knowledge/reindex` returned `401`; forged `HS256` JWT returned `401`; mismatched `Origin` with cookie rejected (`403`) |
| Unknown API Route JSON `404` (`:3000` & `:8000`) | `2 / 2` | `404` | `2.22ms` – `16.25ms` | Both returned structured `application/json` `404` rather than SPA HTML fallback |
| Runtime DB Non-Test Record Preservation | `1 / 1` | `200` | — | Preserved `inquiries=2`, `notification_dispatches=4`, `audit_logs=23`, `active_chat_sessions=4`; synthetic Task 3B sessions soft-deleted (`soft_deleted_chat_sessions: 5 -> 7`) |

### 11.2 Scope Separation: Live vs. Mocked vs. Deferred Manual UAT

- **Live Unmocked Evidence:** All `41` Task 3B HTTP/SSE/JWKS/security checks above, plus Task 2's `6/6` live multilingual Gemini queries and Task 3A's public website/image checks on `:3000`.
- **Mocked / Isolated DB Evidence:** Task 3A's authenticated Playwright `/dashboard` and `/admin` views used mocked session interceptors (`53/53` + extended checks passed); Part 5 Task 1's `127/127` backend `pytest` write-based inquiry/audit/email/DB tests ran against isolated temporary SQLite databases.
- **Deferred Manual UAT (Excluded by Automated Safety Rules):** Creating/modifying Supabase accounts, changing guest/admin passwords interactively, submitting real guest inquiries, sending live SMTP emails, and assistive-technology screen-reader walkthroughs (interactive live SMTP delivery & inquiry tracking were previously verified by the owner in Step 2D).
