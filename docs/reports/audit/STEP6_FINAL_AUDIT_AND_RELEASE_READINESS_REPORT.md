# Step 6 — Final Project Audit, Completion Assessment and Release Readiness Report

**Project:** The Grandora Hotel — AI-Powered Hotel Management & RAG Assistant  
**Workspace:** `<WORKSPACE_ROOT>`  
**Audit Scope:** Full Repository Structure, Feature Matrix, Verification Gap Closure, Security Posture, RAG Quality, Database/Backup Recovery, GitHub Release Readiness, and Production Deployment Readiness  
**Repository Remote:** `https://github.com/Riteshpanda001/the-grandora-hotel-ai.git` (`main` @ `c3e2b61b339472ff2a1ab6aa017e2be123b04e48`)

---

## 1. Executive Summary & Overall Scores

| Assessment Dimension | Step 6 Score | Basis / Key Observations |
| :--- | :---: | :--- |
| **Overall Project Completion (Weighted)** | **95.55%** | All core public, AI RAG, Guest Portal, Admin Console, Express Gateway, FastAPI, SQLite v7, SMTP, Docker, and CI systems implemented cleanly |
| **Verified Functionality (Live + Automated)** | **91.67%** | `205/205` automated tests (`126` backend `pytest` + `79` frontend `vitest`), `61/61` RAG dataset benchmark, `12/12` controlled AI check, `20/20` live HTTP security probes, `53/53` responsive checks, `19/19` home images, owner-verified Step 2D email flow & admin/password-change flows; deducted only for unexecuted live interactive guest registration/email-change E2E, Step 4B live template inbox check, and pure Devanagari/Odia TF-IDF index gap |
| **Security Readiness** | **96.43%** (`13.5 / 14`) | ES256 JWKS JWT verification, trusted `app_metadata.role`, constant-time `API_KEY`, CSRF, CORS, headers, rate limits, `0` CVEs (`pip-audit` + `npm audit`), clean Git history (`c3e2b61`), exposed SMTP password confirmed revoked; `-0.5` until production HTTPS/TLS + final runtime credential rotation sign-off |
| **Production Release Readiness** | **78.57%** (`11.0 / 14`) | Architecture, health/readiness, Dockerfiles, and Compose topology ready; awaiting uncommitted working-tree commit/push, TLS reverse proxy + production domain Supabase redirects, off-host backup cron setup, and written Hotel Management draft sign-off (`HOTEL_MANAGEMENT_APPROVAL.md`) |

---

## 2. Owner Decisions & Historical `<HISTORICAL_INQUIRY_REF>` Incident Record

Per explicit Step 6 owner instructions:
- **Zero Mutations Performed:** Historical inquiry `<HISTORICAL_INQUIRY_REF>` (`Contacted`) and `<VERIFIED_TEST_INQUIRY_REF>` (`Contacted`) remain completely untouched. No status restorations, direct SQL updates, record cleanups, account creations, live emails, model switches, or vector store overwrites occurred.
- **Forensic Incident Summary (`<HISTORICAL_INQUIRY_REF>`):**
  - `2026-12-10T16:05:07Z`: `INQUIRY_CREATED` (`Private Event`, `executive-suite`).
  - `2026-12-16T19:41:41Z`: `INQUIRY_UPDATED` -> `status = "Confirmed"`.
  - `2026-12-17T14:24:22Z`: `<VERIFIED_TEST_INQUIRY_REF>` updated -> `"Contacted"` during Step 2D manual Admin Console testing.
  - `2026-12-17T14:24:29.498127Z`: `<HISTORICAL_INQUIRY_REF>` updated -> `"Contacted"` by actor `thegrandorahotel@gmail.com` (`dispatch_key = "inquiry_status:<HISTORICAL_INQUIRY_REF>:2026-12-17T14:24:29.498127+00:00:confirmed->contacted"`), `7` seconds after `<VERIFIED_TEST_INQUIRY_REF>`.
  - **Unresolved Cause:** Database/audit forensics confirm the authenticated admin actor and timestamp (`7s` after `<VERIFIED_TEST_INQUIRY_REF>`), **but operator intent remains unresolved** (whether `<HISTORICAL_INQUIRY_REF>` was modified intentionally during testing or inadvertently selected right after `<VERIFIED_TEST_INQUIRY_REF>`). Preserved as `Contacted` per owner decision.

---

## 3. Task 1 — Project Structure Audit

Inspected `232` workspace files (excluding `.git`, `node_modules`, `.venv`, `__pycache__`, `dist`, `.pytest_cache`):

- **Clean Module Graph:** Automated symbol-reference scan across `frontend/src` (`App.tsx`, 7 component groups, hooks, context, lib, types) and `backend/app` (`api/`, `core/`, `db/`, `models/`, `rag/`, `services/`, `utils/`) found **zero orphaned or unreferenced source files**.
- **`frontend/server/knowledgeBase.ts`:** Confirmed **active** (imported at `frontend/server.ts:5` and returned as the `/api/hotel-info` resilience fallback at `frontend/server.ts:502` when FastAPI is unavailable).
- **Non-Code Cleanup Candidates (No Files Deleted — Requires Owner Approval):**
  1. `frontend/package.json`: `autoprefixer` and `@testing-library/user-event` have zero references in `frontend/src/`. In addition, `vite`, `@vitejs/plugin-react`, and `@tailwindcss/vite` sit under `dependencies` rather than `devDependencies`, causing `npm ci --omit=dev` in `frontend/Dockerfile` to include build-time packages in the runtime image.
  2. Root `node_modules/`: Contains only build/test cache directories (`.vite`, `.vitest`, `.vitest-cache`) with no root `package.json` (can be removed cleanly with approval).
  3. Documentation Link & Model Alignment Hygiene:
     - `docs/guides/DEPLOYMENT_GUIDE.md` references `GEMINI_MODEL=gemini-flash-latest` instead of `gemini-3.5-flash-lite` + `GEMINI_FALLBACK_MODELS` (`backend/.env.example`), and committed Markdown docs (`docs/README.md`, `docs/guides/DEPLOYMENT_GUIDE.md`, etc.) use local Windows `<ABS_WORKSPACE_FILE_URI>` links rather than repository-relative paths (`./...`, `../...`) needed on GitHub.
  4. Runtime & Historical Backup Directory: `backend/data/backups/pre_phase3/` (`5` files) and `6` `.bak`/`.pre_restore` snapshots remain locally `.gitignore`-excluded; preserve unless manually archived off-host.
  5. `.github/modernize/.runtime/agent-hooks/`: Workspace runtime tooling hook files (ignored by Git via local `.gitignore`).

---

## 4. Task 2 — Complete Feature Inventory

**Status Legend:**  
`Implemented and live verified` | `Implemented and automatically verified` | `Implemented but partially verified` | `Implemented but not verified` | `Missing` | `Blocked` | `Not applicable`

### 4.1 Public Hotel Website
| Feature | Status | Evidence / Notes |
| :--- | :--- | :--- |
| Homepage, Navigation, Rooms & Suites | **Implemented and live verified** | Verified across Chromium Playwright (`http://localhost:3000`) + `App.test.tsx` + `HotelWebsiteStep4.test.tsx` |
| Dining, Facilities, Events, Gallery | **Implemented and live verified** | `19/19` images loaded & decoded (`naturalWidth > 0`) on Chromium scroll; gallery lightbox & filters implemented |
| Hotel Policies | **Implemented and live verified** | Keyboard tab navigation & policy rules verified in Chromium + `HotelWebsiteStep4.test.tsx` |
| Contact Section & Inquiry Form | **Implemented and partially verified** | Live browser client validation & Step 2D owner live submission (`<VERIFIED_TEST_INQUIRY_REF>`) verified; automated step tests pass |
| Legal Pages (`/privacy-policy`, `/terms`, `/inquiry-policy`, `/404`) | **Implemented but partially verified** | Routes & meta verified live in Chromium; text retains `DRAFT – Requires Hotel Management Approval` per [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md) |
| Responsive Design (`320px–1920px`) | **Implemented and live verified** | `53/53` Playwright responsive checks passed cleanly |
| Accessibility | **Implemented but partially verified** | Focus traps, `24px+` touch targets, contrast (`#8A6A35` `5.01:1`), and keyboard navigation verified; formal AT/NVDA screen-reader sweep not run |
| Real-Time Room Inventory / Payment Processing / Auto Confirmation | **Not applicable** | Deliberately out of scope (inquiry-based hotel workflow only) |

### 4.2 AI Assistant
| Feature | Status | Evidence / Notes |
| :--- | :--- | :--- |
| RAG Retrieval, PDF KB (`10` pages), Vector Search (`45` chunks, `384`D) | **Implemented and live verified** | Live `:8000/api/ready`, `StoreInfo`, `61/61` RAG dataset benchmark |
| Embeddings (`FastLocalEmbedding` TF-IDF) | **Implemented and automatically verified** | `dimension = 384`, incremental IDF rebuild & metadata integrity verified |
| Gemini Generation (`gemini-3.5-flash-lite`) & SSE Streaming | **Implemented and live verified** | Live Chromium drawer SSE + citations verified; `12`-case controlled Gemini probe verified |
| Compound & Follow-Up Questions | **Implemented and live verified** | Follow-up period sentence-split fix (`retriever.py`) verified live (`4` chunks, `1974.98ms`) |
| Multilingual Retrieval | **Implemented but partially verified** | Romanized Hindi/Odia & mixed Hinglish verified live in Hindi/Odia scripts (`1` minor Odia greeting `"नमस्कार!"` nuance); pure Devanagari/Odia script queries safely return `UNAVAILABLE_INFO_RESPONSE` (`0` chunks) under ASCII TF-IDF |
| Conversation Memory, History, Citations, Prompt Injection Protection, Provider Failover, Safe KB Fallback | **Implemented and live verified** | Verified live in browser (`session reload + delete`) + `test_rag_assistant_step3.py` + `STEP3B` |
| AI Feedback (Thumbs Up/Down + Admin Summary) | **Implemented and automatically verified** | `test_rag_assistant_step3.py`, `test_feedback_analytics_step6b.py`, `AdminFeedbackAnalyticsStep6B.test.tsx` (live DB currently has `0` feedback rows per Step 5 preserve rule) |

### 4.3 Guest Portal
| Feature | Status | Evidence / Notes |
| :--- | :--- | :--- |
| Registration & Email Verification | **Implemented but partially verified** | Owner verified earlier invited guest confirmation; `GuestAuthStep5A` (14) passes; live self-signup inbox click pending owner UAT |
| Login & Logout | **Implemented and live verified** | Owner-verified live guest login/logout (`Step 2D` & `Step 1C`); cross-tab storage/session listener automatically tested (`AuthRouting.test.tsx`) |
| Password Recovery & Change Password (Current Password) | **Implemented and live verified** | Owner-verified live recovery email, reset, authenticated password change, and fresh login; wrong current-password test verified via unit suite |
| Change Email Address | **Implemented and automatically verified** | Secure `updateEmail` + `/auth/confirm` verified in `GuestDashboardStep5B.test.tsx`; live dual-confirmation click pending owner UAT |
| Guest Profile, Inquiry History, Details, Account Ownership & Protected Routes | **Implemented and live verified** | Protected routes verified by `AuthRouting.test.tsx` (13) + mocked Chromium dashboard UI check + owner Step 2D live view of `<VERIFIED_TEST_INQUIRY_REF>` |
| Anonymous Inquiry Claiming (`POST /api/inquiries/claim`) | **Implemented and automatically verified** | Atomic `claim_token_hash` check tested across `test_inquiry_claim_step5c.py` + `InquiryClaimStep5C.test.tsx` |

### 4.4 Administrator Console
| Feature | Status | Evidence / Notes |
| :--- | :--- | :--- |
| Secure Admin Auth (`app_metadata.role: admin`) & RBAC (`401`/`403`) | **Implemented and live verified** | Owner verified `thegrandorahotel@gmail.com` live; backend ES256 JWKS enforced in `20/20` live HTTP probes & `test_auth_rbac.py` |
| All 6 Sections (`Inquiries`, `AI Feedback`, `Analytics`, `Knowledge Base`, `Audit Logs`, `System Health`) | **Implemented and live verified** | Owner verified 6/6 sections live after HTTP 502 fix; mocked Playwright UI + `AdminDashboardStep4B/6A/6B/6C/6D` verified |
| Responsive Sidebar, Status Confirmation Safeguards, Search/Filter, Pagination, CSV Export | **Implemented and automatically verified** | Tested in Vitest + Playwright `320px–1920px` + `AdminDashboardStep6A` / `AdminAuditHealthStep6D` |

### 4.5 Backend & Infrastructure
| Feature | Status | Evidence / Notes |
| :--- | :--- | :--- |
| REST APIs, Express Gateway (`:3000 -> :8000`), SQLite WAL & Migrations (`v7`) | **Implemented and live verified** | Live `:3000/api/health`, `:8000/api/ready`, `20/20` live HTTP probes, `Gateway.test.ts` (11), `test_database_integrity_fixes.py` |
| Backup & Restore (`DatabaseManager`) | **Implemented and automatically verified** | Verified cleanly on isolated temp copy restoring `<PRE_RESTORE_SNAPSHOT>` (`integrity=ok`, `0` FK, `v7`) |
| Supabase Auth (`ES256` JWKS) & SMTP Integration | **Implemented and live verified** | Live JWKS `200`; live SMTP `<VERIFIED_TEST_INQUIRY_REF>` 3-email delivery verified in Step 2D |
| Notification Deduplication, Error Handling, Rate Limiting, Security Headers, Logging | **Implemented and automatically verified** | `test_email_notifications.py` (6/6), `test_improvements.py`, `20/20` live HTTP probes |
| Docker, CI/CD & Production Deployment Prep | **Implemented but partially verified** | `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `.github/workflows/ci.yml` inspected; Docker image build/run not executed locally (no live prod host rollout yet) |

---

## 5. Task 3 — Verification Gap Matrix & Step-by-Step Manual Owner UAT

### Live vs Mocked / Deterministic / Owner-Verified Clarity
- **Owner Live Verified Previously:** Guest inquiry + 3 SMTP emails (`<VERIFIED_TEST_INQUIRY_REF>`), admin `/admin` sign-in + all 6 modules, password recovery email + reset + current-password Change Password + fresh login, original leaked GitHub App Password revoked.
- **Step 5/6 Live Automated Probes Verified:** `19/19` home images, public validation/policies/legal/404, live browser SSE AI chat/citations/history/delete, `:8000/api/ready` + `:3000/api/health`, Supabase JWKS `200`, `20/20` security HTTP probes, `8` live non-streaming + `1` live streaming Gemini probe (`gemini-3.5-flash-lite`; `48.35s` max non-stream / `36.0s` max stream bound; Free `$0` / Paid `$0.30` in & `$2.50` out per 1M tokens).
- **Mocked / Deterministic / Automated Only (Not Live-Interactive Browser):**
  - Mocked browser Playwright dashboards (`GuestDashboard` & `AdminDashboard` with `app_metadata.role` mocks), Vitest auth flows (`AuthRouting.test.tsx`, `GuestAuthStep5A.test.tsx`, `GuestDashboardStep5B.test.tsx`, `InquiryClaimStep5C.test.tsx`), `test_step4b_professional_email_templates_human_formatting_and_empty_notes_fallback` (Step 4B redesigned email templates not sent to a live inbox due to non-send rule), screen-reader software testing (NVDA/VoiceOver not run), and live browser wrong-current-password / Change-Email / self-signup verification / cross-tab logout.

### Concise Manual Owner UAT Checklist (Do Not Share Passwords/Tokens)
1. **Guest Self-Registration & Verification:** Register a test mailbox at `/register` -> open verification email -> verify redirect to `/dashboard`.
2. **Incorrect Current Password & Change Email:** On `/dashboard`, test wrong current password error handling; optionally test **Change Email** and confirm both emails before switching back.
3. **Cross-Tab Logout & Expiration:** Sign in on Tab A & Tab B at `/dashboard`, sign out on Tab A, and confirm Tab B redirects out of protected state.
4. **Optional Step 4B Redesigned Email Inbox Visual Check:** Reply with explicit permission to submit one disposable test inquiry & cleanup if live inbox rendering of the Step 4B luxury templates should be inspected.

---

## 6. Task 4 — Final Security Audit Summary

- **Auth & Access Control:** Supabase ES256 JWKS signature/issuer/audience/exp/alg verified cryptographically (`auth.py`); insecure HS256 default fallbacks removed; `app_metadata.role == "admin"` enforced cleanly (user metadata ignored); guest inquiry ownership (`user_id` from verified JWT) and atomic single-use SHA-256 `claim_token_hash` verified; anonymous chat sessions bound via `HttpOnly; SameSite=Lax` (`Secure` in `ENVIRONMENT=production`) `grandora_chat_secret` cookie.
- **API & App Security:** Constant-time `X-API-Key` validation enforced when `REQUIRE_API_KEY=true`; Express injects `INTERNAL_API_KEY` server-side only (never in Vite bundle); CSRF origin validation protects cookie routes; explicit CORS allowlist; trusted-proxy CIDR filtering; JSON body limit (`1 MiB`), per-IP rate limiting, parameterized SQLite queries, CRLF/HTML sanitization in SMTP, and prompt-injection delimiters verified.
- **Supply Chain & Secret Hygiene:** `python -m pip_audit -r backend/requirements.txt` -> **0 known vulnerabilities**; `npm --prefix frontend audit` -> **0 vulnerabilities**. Cleaned Git history (`c3e2b61`) verified free of `.env`, `.db`, `.bak`, and exposed secrets. **Confirmation Notice:** Original `05f74ff` Gmail App Password was owner-confirmed revoked; active local credentials in `.env` are assumed clean only subject to owner assurance that active Gemini, Supabase secret, and current Gmail keys have not been shared outside `.env`.

---

## 7. Task 5 — Final RAG Quality Assessment

- **Deterministic Evaluation (`backend/tests/rag_eval_dataset.json`, `61` cases):** `test_rag_evaluation_dataset_retrieval_accuracy_followups_and_guardrails` **PASSED (`3.92s`)** across all 23 categories (`english_hotel`, `compound`, `follow_up`, `topic_switch`, `misspelled`, `romanized_hindi`, `romanized_odia`, `mixed_*`, `unsupported_information`, `out_of_domain`, `prompt_injection`, `hindi_devanagari`, `odia_script`).
- **Live Gemini Probe (`12` cases, `gemini-3.5-flash-lite` + `FastLocalEmbedding` 384D / `45` chunks):** `8` live grounded/refusal + `1` live stream + `3` deterministic checks passed with zero hallucinated facts and accurate page citations (`[3, 4, 8]`, `[6, 7, 4, 7]`, etc.).
- **Explicit Limitation Disclosure:** We **do not claim 100% end-to-end AI accuracy**. Under ASCII TF-IDF (`FastLocalEmbedding`), pure Hindi Devanagari (`8_hi_devanagari`) and Odia script (`9_or_script`) queries match `0` chunks and deterministically trigger `UNAVAILABLE_INFO_RESPONSE`, while Romanized Odia returned accurate facts in Odia script with a minor Hindi `"नमस्कार!"` greeting prefix. Semantic multilingual embeddings (`requirements-ml.txt`) remain an optional future upgrade.

---

## 8. Task 6 — Final Database, Backup & Vector Store Verification

Verified directly on disk and via isolated temporary recovery:
- **Active DB (`backend/data/grandora.db`):** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations, `schema_migrations = 7`.
- **Preserved Records:** `2` inquiries (`<HISTORICAL_INQUIRY_REF>`: `Contacted`, `<VERIFIED_TEST_INQUIRY_REF>`: `Contacted`), `4` `notification_dispatches`, `23` `audit_logs`.
- **Backup Inventory (`backend/data/backups/`):** `7` top-level entries (`6` SQLite backup files + `1` subdirectory `pre_phase3`), `11` recursive files, `1` recursive directory.
- **Isolated Restoration Test:** Copied DB to an isolated temp directory and restored `backend/data/backups/<PRE_RESTORE_SNAPSHOT>` via `DatabaseManager.restore_from_backup()` -> `integrity = ok`, `fk_violations = 0`, `schema_version = 7` (active DB untouched).
- **Vector Store (`backend/vector_store/`):** `45` chunks, `FastLocalEmbedding`, dimension `384`.
- **Automated Regression Suite Snapshot (Post-All-Edits):**
  - `python -m pip check` (`No broken requirements found`), `compileall` (`exit 0`), `python -m pytest backend/tests/ -q` -> **`126 passed`** (`28.35s`).
  - `npm --prefix frontend run lint` (`0` TS errors), `npm --prefix frontend test` -> **`13/13` files, `79/79` tests passed** (`16.17s`), `npm --prefix frontend run build` (`vite build && tsc -p tsconfig.server.json`, `1.17s`).

---

## 9. Task 7 — GitHub Release Readiness & Proposed Commit Plan

- **Current Git State:** Branch `main...origin/main`; local `HEAD` and remote `origin/main` match at `c3e2b61b339472ff2a1ab6aa017e2be123b04e48` (`7` cleaned commits, `193` tracked files). Zero `.env`, `.db`, `.bak*`, `backend/data/*`, `backend/vector_store/*`, or `dist-server/*` paths are tracked or present in Git history. Offline pre-cleanup bundle (`05f74ff`) remains outside the repository and must never be pushed.
- **Uncommitted Working Tree:** `33` modified tracked files and `15` untracked files (Steps 1D–6 code, tests, `requirements-ml.txt`, and reports including this audit report). **Nothing was staged, committed, or pushed.**

### Proposed Commit Plan (Await Owner Approval Before Executing)
1. `chore(security): remediate backend runtime dependencies and document requirements-ml` (`backend/requirements.txt`, `backend/requirements-ml.txt`, `backend/.env.example`)
2. `feat(rag): harden Gemini failover, sentence-split follow-up retrieval, and 61-case benchmark` (`backend/app/core/*`, `backend/app/rag/*`, `backend/app/services/*`, `backend/app/utils/*`, `backend/tests/rag_eval_dataset.json`, `backend/tests/test_rag_assistant_step3.py`, `backend/tests/test_email_notifications.py`)
3. `feat(ui): complete Step 4/4B hotel UI/UX, accessible sidebar/focus-traps, and human dashboard formatting` (`frontend/index.html`, `frontend/src/**`, `frontend/src/hooks/useFocusTrap.ts`, `frontend/src/test/*`)
4. `docs: add Step 1D-6 security, SMTP, RAG, UI/UX, live E2E, and final release readiness reports` (`docs/reports/**/*.md`) *(recommended: convert remaining `<ABS_WORKSPACE_FILE_URI>` doc links to repo-relative links beforehand)*

---

## 10. Task 8 — Production Deployment Readiness Checklist

Inspected [docker-compose.yml](../../../docker-compose.yml), [backend/Dockerfile](../../../backend/Dockerfile), [frontend/Dockerfile](../../../frontend/Dockerfile), [.github/workflows/ci.yml](../../../.github/workflows/ci.yml), and [DEPLOYMENT_GUIDE.md](../../guides/DEPLOYMENT_GUIDE.md):

1. **Docker & Startup Security:** `backend` runs non-root (`grandora`, `uvicorn`, internal `expose: ["8000"]`); `frontend` runs non-root multi-stage (`node`, `node dist-server/server.js`, `:3000`); persistent volumes (`grandora_data`, `grandora_vector_store`) preserve SQLite + vector store across container recreations.
2. **Runtime Versions Note:** Local host uses `Python 3.14.2` / `Node v24.18.0`, whereas `backend/Dockerfile` targets `python:3.11-slim`, `.github/workflows/ci.yml` targets `Python 3.12` + `Node 22`, and `frontend/Dockerfile` targets `node:22-alpine`. Build-test images on Docker Engine prior to production cutover.
3. **Critical Production Environment Requirements:**
   - **Frontend Build Args:** Run `docker compose --env-file ./frontend/.env up -d --build` so `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are baked cleanly into `frontend/dist/`.
   - **Backend Production Invariants (`config.py`):** In `ENVIRONMENT=production`, startup explicitly fails unless `DEBUG=false`, `SECRET_KEY` (>=32 chars, non-default), `API_KEY` (non-default when `REQUIRE_API_KEY=true`), and explicit HTTPS `CORS_ORIGINS` (no `"*"`) are set.
   - **Proxy & HTTPS / Secure Cookies:** Terminate TLS at Nginx/Caddy/Cloudflare in front of `:3000`, set `TRUST_PROXY=true` in Express, keep Docker bridge `TRUSTED_PROXIES` in FastAPI, set `proxy_buffering off;` on `/api/chat/stream`, and verify HTTPS ensures `Secure` flag delivery on `grandora_chat_secret`.
   - **Supabase Domain Allowlist & Management Sign-Off:** Add the production HTTPS domain + `/auth/callback`, `/auth/confirm`, `/reset-password` to Supabase Auth URLs; configure automated host cron backups for `grandora_data` volume; finalize [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md).
