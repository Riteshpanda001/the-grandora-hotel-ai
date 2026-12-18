# Test & Verification Report — The Grandora Hotel

**Date:** 2026-12-16  
**Executed After All Final Edits**

---

## 1. Automated Verification Results

| Check | Command | Outcome | Scope & Boundaries |
| :--- | :--- | :--- | :--- |
| **Python Dependencies** | `python -m pip check` | **PASS** (`No broken requirements found`) | Verified against active Python 3.14 environment |
| **Python Bytecode Compile** | `python -m compileall -q backend/app backend/scripts` | **PASS** (Exit `0`) | All backend modules and utility CLI scripts |
| **Backend Pytest Suite** | `python -m pytest backend/tests/ -v` | **PASS (`120 passed, 0 failed` in `19.87s`)** | Uses isolated temp SQLite DBs via `conftest.py`, local `FastLocalEmbedding` + real PDF KB, ephemeral ES256/HS256 test JWTs, mocked LLM fallback, and mocked `smtplib` SMTP transport (`6` expected Starlette/PyJWT short-key test fixture warnings) |
| **Frontend TypeScript Check** | `npm --prefix frontend run lint` (`tsc --noEmit`) | **PASS** (`0` errors) | React SPA + TypeScript strict checks |
| **Frontend Vitest Suite** | `npm --prefix frontend test` (`vitest run`) | **PASS (`12 files, 72 passed, 0 failed` in `14.28s`)** | `Gateway.test.ts` (`11`) binds real HTTP servers on ephemeral ports (`node:http`); remaining `11` UI/auth suites mock `@supabase/supabase-js` and `fetch` |
| **Total Automated Tests** | Backend + Frontend | **PASS (`192 passed, 0 failed`)** | Zero skipped or disabled assertions |
| **Frontend Production Build** | `npm --prefix frontend run build` | **PASS** (`vite build && tsc -p tsconfig.server.json`, `1.03s`) | Built `dist/` SPA bundle and `dist-server/server.js` cleanly |

---

## 2. Database, Vector Store & Bundle Hygiene Verification

| Verification Check | Observed Output | Status |
| :--- | :--- | :--- |
| **SQLite Schema & Integrity (`backend/data/grandora.db`)** | `schema_version=7`, `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations, preserved counts: `inquiries=1`, `chat_sessions=1`, `chat_messages=2`, `feedback=0`, `audit_logs=19`, `notification_dispatches=0` | **PASS** |
| **Pre-Migration Backup (`backend/data/backups/`)** | `<BACKUP_SNAPSHOT>` validated (`schema_version=6`, `ok`) before `v7` upgrade | **PASS** |
| **Isolated Backup & Restore Test** | Temp copy backed up (`bak_valid_ver=7`) and restored cleanly (`restored_ver=7`) | **PASS** |
| **Vector Store (`backend/vector_store/store_info.json`)** | `chunk_count=45`, `embedding_model='FastLocalEmbedding'`, `dimension=384` | **PASS** |
| **Production Bundle Secret Scan (`frontend/dist/`)** | `0` backend keys or secrets in bundle (only library string `startsWith('sb_secret_')` inside `@supabase/supabase-js` browser safety check) | **PASS** |

---

## 3. Live Network & Local Server Probes

| Probe Target | Observed Result | Status |
| :--- | :--- | :--- |
| **Isolated Express (`:3011`) -> FastAPI (`:8011`)** (`REQUIRE_API_KEY=true`, temp DB copy) | `/api/ready` -> `200` (`schema_version: 7`, `indexed_chunks: 45`); `/api/hotel-info` -> `200`; `/api/does-not-exist` -> `404` JSON; direct `:8011/api/inquiries/my` unauth -> `401`; `/api/health/knowledge` unauth -> `401`; `POST /api/chat` -> `200` (grounded offline KB retrieval inside sandbox) | **PASS** |
| **Live Supabase Project (`jdhgylaxvtgycftitoxn.supabase.co`)** | `JWKS`, `/auth/v1/settings`, `/auth/v1/admin/users` (`manage_admin.py list`) all returned Cloudflare **`HTTP 526 Invalid SSL certificate`** on 2026-12-16 | **FAIL (External Infra / MANUAL ACTION REQUIRED)** |
| **Live Gemini API (`gemini-flash-latest`)** | Returned transient **`503 UNAVAILABLE`** (`model currently experiencing high demand`) on 2026-12-16 single probe (note: `gemini-flash-latest` previously succeeded in Step 7A/7B) | **PARTIAL (Transient Upstream Capacity)** |
| **Live Hosted Browser E2E & Multi-Viewport (`320px–1920px`)** | Skipped automatically (`DevToolsActivePort` missing + `0` hosted Supabase users pending approval & origin SSL fix) | **NOT TESTED (MANUAL ACTION REQUIRED)** |

---

## 4. Final Consolidated Verification Refresh (`2026-12-18`)

- **Backend:** `python -m pip check` (`No broken requirements found`), `python -m compileall -q backend/app backend/scripts` (`exit 0`), `python -m pytest backend/tests/ -q` (`128 passed` in `32.81s`), `test_rag_evaluation_dataset_retrieval_accuracy_followups_and_guardrails` (`97` cases in [rag_eval_dataset.json](../../../backend/tests/rag_eval_dataset.json) passed in `5.48s`), `python -m pip_audit -r backend/requirements.txt` (`No known vulnerabilities found`).
- **Frontend:** `npx --prefix frontend tsc -p frontend/tsconfig.json --noEmit --noUnusedLocals` (`0` errors, unused imports cleaned), `npm --prefix frontend test -- --maxWorkers=1` (`14` test files including [MandatoryInquiryAuth.test.tsx](../../../frontend/src/test/MandatoryInquiryAuth.test.tsx) and Render `BACKEND_HOSTPORT` in [Gateway.test.ts](../../../frontend/src/test/Gateway.test.ts)), `npm --prefix frontend run build` (`vite build && tsc -p tsconfig.server.json`), `npm --prefix frontend audit` (`found 0 vulnerabilities`).
- **Live Local Stack & SQLite (`:8000` / `:3000`):** `/api/ready` (`200`, `schema_version=7`, `indexed_chunks=45`), `/api/health` (`200`), anonymous `POST /api/inquiries` -> `401` on both `:3000` and `:8000`, `8/8` SPA routes -> `200`, SQLite `integrity_check = ok` (`0` FK violations, `3` inquiries, `6` dispatches, `24` audits, `0` feedback).
- **Blocked Locally:** Docker (`docker: not installed`) and live Chrome DevTools MCP (`DevToolsActivePort` `ENOENT`).
