# Step 6B — Release Cleanup & Part 5 Task 4A Runtime Integrity Report

**Project:** The Grandora Hotel — AI-Powered Hotel Management & RAG Assistant  
**Phase:** Step 6B Consolidation & Part 5 Task 4A Runtime / Database Integrity Verification  
**Verification Date:** `2026-12-18`  
**Scope:** Read-only verification of runtime SQLite integrity, existing operational records, chat session/tombstone breakdown, backup inventory, isolated temporary backup restoration, vector store preservation, configuration consistency, live `:8000` / `:3000` health, and Task 3D code/documentation presence.

> **Strict Non-Mutation Notice:** No live SQLite records, backup files, vector store files, `.env` credentials, Supabase accounts, SMTP settings, or Git commits were modified during Task 4A. Backup restoration was tested strictly against a temporary copy in `tempfile.TemporaryDirectory()`. Unexpected differences (specifically `3` test-origin active chat sessions alongside `1` pre-existing active session) are documented transparently below rather than altering database rows.

---

## 1. SQLite Database Integrity & Operational Record Preservation (`backend/data/grandora.db`)

Verified via read-only SQLite URI (`mode=ro`) inspection:

| Check | Expected Baseline | Observed Result (`2026-12-18`) | Status |
| :--- | :---: | :--- | :---: |
| **`PRAGMA integrity_check`** | `ok` | `['ok']` | **PASS** |
| **`PRAGMA foreign_key_check`** | `0` violations | `0` violations | **PASS** |
| **Schema Version (`schema_migrations`)** | `v7` | `7` | **PASS** |
| **Existing Inquiries** | `2` (`Contacted`) | `2`: inquiry #1 (`Private Event`, `executive-suite`, **`Contacted`**) & inquiry #2 (`Reservation Inquiry`, `deluxe-room`, **`Contacted`**) | **PASS** |
| **Notification Dispatches** | `4` | `4` | **PASS** |
| **Audit Logs** | `23` | `23` | **PASS** |

### Chat Sessions vs. Synthetic Test Tombstones Breakdown

| Category | Count | Details & Provenance |
| :--- | :---: | :--- |
| **Active Chat Sessions (`deleted_at IS NULL`)** | **`4`** | `<PRE_PART5_ANON_SESSION>` (`2026-12-17T16:50:00Z` — preserved pre-Part 5 anonymous session); **`3` transient un-deleted anonymous test sessions from Part 5** reported transparently without altering live DB: `<TRANSIENT_TASK3A_SESSION>` (`18:37:23Z`, Task 3A initial drawer probe before SSE route mock) and `<TRANSIENT_TASK3B_SESSION_1>` / `<TRANSIENT_TASK3B_SESSION_2>` (`18:44:17Z`–`18:44:20Z`, Task 3B Run 1 before `/api/chat/history/{id}` delete path correction). *(Zero authenticated guest/admin sessions altered.)* |
| **Soft-Deleted Tombstones (`deleted_at IS NOT NULL`)** | **`7`** | `<HISTORICAL_TOMBSTONE_SESSION>` (historical `2026-12-12` tombstone); `<STEP5_TOMBSTONE_1>` & `<STEP5_TOMBSTONE_2>` (`2026-12-17T16:51–16:54Z` Step 5 tombstones); `<TASK3B_TOMBSTONE_1>`..`<TASK3B_TOMBSTONE_4>` (`2026-12-17T18:46:12Z`–`18:46:54Z` Task 3B synthetic session cleanups via `DELETE /api/chat/history/{id}`). |

---

## 2. Backup Inventory & Isolated Restoration Verification

- **Backup Directory (`backend/data/backups/`) Preservation:**
  - **Top-level entries (`7`):** `5` timestamped `grandora.db.bak.<ts>` snapshots (`<BACKUP_SNAPSHOT_1>`–`<BACKUP_SNAPSHOT_5>`), `1` `grandora.db.pre_restore.<ts>` snapshot (`<PRE_RESTORE_SNAPSHOT>`), and `1` `pre_phase3` subdirectory.
  - **Recursive count:** **`11` files**, **`1` subdirectory** (`pre_phase3`).
- **Isolated Temporary Restoration Test (`tempfile.TemporaryDirectory()`):**
  - Initialized a temporary `DatabaseManager` against an isolated copy of `grandora.db`, created an atomic online backup (`<ISO_TEMP_BACKUP>`), and executed `DatabaseManager.restore_from_backup()` from `backend/data/backups/<BACKUP_SNAPSHOT_5>`.
  - Verified restored temporary database: `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations, `schema_version = 7`, `inquiries = 1`, `notification_dispatches = 0`, `audit_logs = 19` *(matching historical backup snapshot `<BACKUP_SNAPSHOT_5>` prior to Step 2D)*. Live `backend/data/grandora.db` and `backend/data/backups/` remained untouched.

---

## 3. Vector Store, Configuration Consistency & Live Service Readiness

- **Vector Store (`backend/vector_store/store_info.json`):** `chunk_count = 45`, `dimension = 384`, `embedding_model = "FastLocalEmbedding"`, `vocab_signature = "3cac2db2e692b69384a687ce231101de0ab67ac21658b3bfe02f69bb6e43004b"` (**intact**).
- **Environment Configuration Consistency (`0` secret values exposed):**
  - `SUPABASE_URL == VITE_SUPABASE_URL` (`true`).
  - `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_ALGORITHM == "ES256"`, `SUPABASE_SECRET_KEY`, and `VITE_SUPABASE_PUBLISHABLE_KEY` present (`true`).
  - `REQUIRE_API_KEY == true` and `backend/.env` `API_KEY == frontend/.env` `INTERNAL_API_KEY` (`true`).
  - All `7` `SMTP_*` keys present in `backend/.env` (`true`).
  - Active Gemini config: primary `gemini-3.5-flash-lite`, fallbacks `["gemini-flash-lite-latest", "gemini-3-flash-preview"]`.
- **Live Health & Readiness Endpoints:**
  - `GET http://127.0.0.1:8000/api/ready` -> **`HTTP 200`** (`ready: true`, `database_connected: true`, `schema_version: 7`, `vector_store_loaded: true`, `indexed_chunks: 45`).
  - `GET http://127.0.0.1:3000/api/health` -> **`HTTP 200`** (`ok: true`, `fastapi_backend.status: "healthy"`, `total_chunks: 45`).

---

## 4. Task 3D Artifacts & Documentation Consolidation

Confirmed present in the active workspace:

- Retrieval entity-anchoring fix in [rag_pipeline.py](../../../backend/app/rag/rag_pipeline.py) (`_extract_prior_entity_anchor`, explicit switch preservation, OOV follow-up guard) and [retriever.py](../../../backend/app/rag/retriever.py) (`_SPEC_OCCUPANCY_TOKENS`, cross-clause anchoring, `[p3_c4, p3_c5]` table-header ordering).
- Expanded `97`-case benchmark (`78` supported, `19` negative/refusal) in `backend/tests/rag_eval_dataset.json` and `test_task3d_deluxe_and_multiturn_followup_entity_anchoring()` in `backend/tests/test_rag_assistant_step3.py` (`128` backend tests verified passing in Task 3D).
- Updated [MULTILINGUAL_RAG_VERIFICATION_REPORT.md](../testing/MULTILINGUAL_RAG_VERIFICATION_REPORT.md) with Section `6` documenting Task 3D's `97`-case dataset, `128` backend `pytest` passes, and live Deluxe Room / Luxury Suite occupancy checks.
- Companion reports updated across Step 6B Part 5: [STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md](STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md), [RESPONSIVE_ACCESSIBILITY_TEST_REPORT.md](../testing/RESPONSIVE_ACCESSIBILITY_TEST_REPORT.md), [STEP5_LIVE_INTEGRATION_E2E_REPORT.md](../testing/STEP5_LIVE_INTEGRATION_E2E_REPORT.md), [SECURITY_AUDIT.md](../security/SECURITY_AUDIT.md), and [FINAL_GITHUB_RELEASE_MANIFEST.md](FINAL_GITHUB_RELEASE_MANIFEST.md).

---

## 5. Step 6B Part 5 Task 4B: Docker & Production Verification (`2026-12-18`)

### 5.1 Docker Engine & Compose Availability (`BLOCKED` on This Host)

- **`docker` / `docker compose` CLI Check:** **`NOT INSTALLED`** (`docker` command not recognized; `<DEFAULT_WINDOWS_DOCKER_INSTALL_PATH>` absent).
- **Important Honesty Statement:** Because Docker Engine and Docker Compose are unavailable on this Windows host, `docker compose config` CLI validation, container image builds (`backend/Dockerfile`, `frontend/Dockerfile`), Docker Compose bridge networking, and container-restart tests **could not be executed and are NOT claimed as passing**.

### 5.2 Static Docker & `.dockerignore` Configuration Audit (`PASS` by Inspection)

- **[docker-compose.yml](../../../docker-compose.yml):** Keeps `backend` private via `expose: ["8000"]` (no host port binding), publishes only `frontend` port `3000:3000`, configures `ENVIRONMENT: production`, `DATA_DIR: /app/data`, `VECTOR_STORE_DIR: /app/vector_store`, internal bridge `TRUSTED_PROXIES`, `BACKEND_URL` / `FASTAPI_URL=http://backend:8000`, `depends_on: backend: condition: service_healthy`, graceful stop periods (`20s` / `15s`), and named persistent volumes `grandora_data` & `grandora_vector_store`.
- **[backend/Dockerfile](../../../backend/Dockerfile) & [backend/.dockerignore](../../../backend/.dockerignore):** Multi-layer `python:3.11-slim`, non-root user `grandora`, healthcheck on `/api/ready`, excludes `.env*` (`!.env.example`), `data/`, `*.db*`, `*.bak*`, `tests/`, and caches.
- **[frontend/Dockerfile](../../../frontend/Dockerfile) & [frontend/.dockerignore](../../../frontend/.dockerignore):** Multi-stage `node:22-alpine` (`npm ci && npm run build` -> `npm ci --omit=dev`), injects `VITE_SUPABASE_*` build args, runs non-root user `node` (`node dist-server/server.js`), healthcheck on `/api/health`, excludes `node_modules/`, `dist/`, `.env*`, and `src/test/`. *(No root `.dockerignore` exists; per-service context `.dockerignore` files sit in `./backend` and `./frontend`.)*

### 5.3 Isolated Local Production-Mode Parity Verification (`PASS` — Non-Container Host Test)

Executed `part5_task4b_local_prod_check.py` using pre-built `frontend/dist/` + `frontend/dist-server/server.js` (`NODE_ENV=production` on `:13099`) and FastAPI (`ENVIRONMENT=production DEBUG=false` on `:18099`) with isolated temporary database/vector directories, synthetic secrets (`LLM_PROVIDER=fallback`), and zero external calls:

| Production Invariant Tested (Host Processes, Not Docker) | Observed Result | Status |
| :--- | :--- | :---: |
| **Backend Readiness (`GET :18099/api/ready`)** | `HTTP 200` (`ready: true`, `schema_version: 7`, `indexed_chunks: 45`) | **PASS** |
| **Express Gateway Health & Proxy (`GET :13099/api/health`)** | `HTTP 200` (`ok: true`, `fastapi_backend.status: "healthy"`) | **PASS** |
| **Built Frontend SPA Serving (`GET :13099/`)** | `HTTP 200` (`<div id="root"`, `X-Content-Type-Options: nosniff`) | **PASS** |
| **Development Docs Disabled in Production (`ENVIRONMENT=production`, `DEBUG=false`)** | `GET /docs` -> `HTTP 404`; `GET /redoc` -> `HTTP 404` | **PASS** |
| **Production `X-API-Key` Enforcement (`:18099/api/chat/sessions`)** | Missing key -> `HTTP 401`; wrong key -> `HTTP 403` | **PASS** |
| **Production Security Headers & CORS Allowlist** | `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Frame-Options: DENY`, `nosniff`, `Cross-Origin-Opener-Policy: same-origin`; untrusted `Origin: https://attacker.evil` received no `Access-Control-Allow-Origin` | **PASS** |
| **SQLite Persistence & `Secure` Cookie Flag Across Restart** | Anonymous `grandora_chat_secret` cookie set `HttpOnly; Secure`; after terminating and restarting FastAPI on `:18099` against the same temp `data_dir`, `GET /api/chat/history/{sid}` returned `HTTP 200` with `2` persisted messages | **PASS** |

### 5.4 Production Deployment & Operational Requirements Review

1. **HTTPS & Reverse Proxy Required for Anonymous Chat Cookies:** Because production FastAPI sets `Secure` on `grandora_chat_secret`, live browsers will drop/omit the anonymous session cookie over plain `http://` — production traffic **must** terminate TLS at an HTTPS reverse proxy (Nginx/Caddy/Cloudflare/ALB) forwarding `X-Forwarded-Proto: https` & `X-Forwarded-For` with `TRUST_PROXY=true` and `proxy_buffering off;` on `/api/chat/stream`.
2. **Build-Time & Environment Hardening:** Deploy via `docker compose --env-file ./frontend/.env up -d --build` (so `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are baked into `frontend/dist`), explicitly set `DEBUG=false` alongside `ENVIRONMENT=production`, replace local `CORS_ORIGINS` (`localhost:3000`) with exact production HTTPS origins in both `.env` files, and verify Docker image build + `docker compose config` in a Docker-enabled CI/staging host.
3. **Supabase Redirect URLs:** Add production `https://<domain>/auth/callback`, `https://<domain>/auth/confirm`, and `https://<domain>/reset-password` (plus matching Site URL) in Supabase Auth settings.
4. **Persistent Volumes & Backup Scheduling:** Retain named volumes `grandora_data` and `grandora_vector_store`, and schedule periodic host cron backups invoking `DatabaseManager.create_backup()` (plus off-host snapshots), since `docker-compose.yml` does not run an internal cron scheduler.

---

## 6. Step 6B Part 5 Task 4C: Final Post-Correction Regression (`2026-12-18`)

Executed after Task 3D code edits without altering source code, dependencies, live records, credentials, or Git state:

| Verification Check | Command / Scope | Exact Final Result |
| :--- | :--- | :--- |
| **Backend Dependency Integrity & Bytecode** | `python -m pip check`; `python -m compileall -q backend/app backend/scripts` | **`No broken requirements found.`**, `compileall` `exit 0` |
| **Backend Automated Test Suite** | `python -m pytest backend/tests/ -q` (isolated temporary DBs for mutation tests) | **`128 passed, 8 warnings in 29.24s`** (`0` failed, `0` skipped) |
| **Expanded RAG Evaluation Benchmark** | `backend/tests/rag_eval_dataset.json` (`test_rag_evaluation_dataset...`) | **`97 / 97` passed** (`78` supported + `19` negative/refusal across `22` categories) |
| **Frontend TypeScript, Vitest & Build** | `npm --prefix frontend run lint`; `npm --prefix frontend test`; `npm --prefix frontend run build` | **`0` TS errors**; **`13 / 13` files, `79 / 79` tests passed in `20.50s`**; Vite/server build **`1.29s`** |
| **Combined Automated Test Count** | `128` backend + `79` frontend | **`207 / 207` passed (`0` failures)** |
| **Uncached Live Hindi & Odia Deluxe Follow-Ups** | `RAGPipeline` + `GeminiProvider` (`gemini-3.5-flash-lite`) | Hindi (`3514.5ms`, pages `[3, 4, 7, 8]`, `p3_c4` #1) & Odia (`2030.7ms`, pages `[3, 4, 7, 8]`, `p3_c4` #1) both accurately reported **`2 adults, 1 child, 3 guests max`** cleanly in target scripts |
| **20-Case Live Security Benchmark** | `step5_security_probe.py` against live `:3000` & `:8000` | **`20 / 20` passed (`0` failed)** |
| **Backend & Frontend Dependency Audits** | `pip_audit` (`requirements.txt` & `requirements-ml.txt`); `npm --prefix frontend audit` | **`0` known vulnerabilities** across all `3` manifests (`exit 0`, ML audit `2m7s`) |
| **Readiness, Health, DB & Vector Store** | `:8000/api/ready`, `:3000/api/health`, `grandora.db` (`mode=ro`), `store_info.json` | Ready/Health **`200`**; DB **`ok`**, `0` FK violations, schema `v7`, `2` inquiries (`Contacted`), `4` dispatches, `23` audits, `4` active sessions (`1` pre-existing + `3` un-deleted Part 5 probes), `7` tombstones; **`45` chunks (`384`D)** |
| **Git Inventory & Documentation Checks** | `git branch -vv`, `git status --short`, `git rev-list --left-right --count origin/main...HEAD`, `audit_docs_privacy.py` | Branch `main` synced `0/0` with `origin/main` at `47d13dd` (`update Backend`); pending docs-only changes: `M docs/reports/testing/MULTILINGUAL_RAG_VERIFICATION_REPORT.md`, `?? docs/reports/development/STEP6B_RELEASE_CLEANUP_REPORT.md`; link/privacy scan **`0` broken links** (`1` pre-existing hotel GM name match in [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md)) |

### Remaining Blockers
1. **Docker Container Verification (`BLOCKED` on This Windows Host):** Docker Engine and `docker compose` CLI are unavailable locally; container builds, Compose CLI validation, and container bridge networking remain unverified inside Docker until run on a Docker-enabled host/CI runner.
2. **Production Runtime Cutover & Owner Git Review:** Production HTTPS reverse proxy (`TRUST_PROXY=true`, SSE `proxy_buffering off;`, Supabase HTTPS redirect URLs, `DEBUG=false`, production `CORS_ORIGINS`), host backup cron scheduling, interactive live UAT (untested by automation safety rules), and owner review/commit of the two pending Step 6B reports remain before public launch.

---

## 7. Step 6B Part 5 Task 5A Final Weighted Project Assessment (`2026-12-18`)

Recalculated strictly using the `13`-category / `158`-point Step 6A weighted rubric (full category matrix and per-item deductions documented in Section `11` of [STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md](../audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md)):

| Metric | Step 6A Baseline | Step 6 Intermediate | Part 5 Task 5A Final (`2026-12-18`) | Summary of Evidence & Conservative Deductions |
| :--- | :---: | :---: | :---: | :--- |
| **Overall Project Completion** | `87.77%` | `95.55%` | **`94.20%`** (`148.0 / 158` weighted) | `+6.43` pts vs Step 6A (`-1.35` pts vs Step 6 intermediate after strictly withholding full credit for blocked Docker testing, unrotated optional `GROK_API_KEY`, live HTTPS TLS deployment, and management `DRAFT` / `PENDING CONFIRMATION`) |
| **Verified Functionality** | `79.96%` | `91.67%` | **`88.80%`** (`140.0 / 158` weighted) | `+8.84` pts vs Step 6A (`-2.87` pts vs Step 6 intermediate; credits `207/207` tests, `97/97` RAG eval, `53/53` Playwright checks, `41/41` live HTTP/SSE checks, live Hindi/Odia Deluxe capacity checks, and Task 4A/4B checks while excluding live credit for mocked Guest/Admin browser sessions, deferred manual UAT, live Step 4B inbox send, and blocked Docker builds) |
| **Security Readiness** | `85.71%` | `96.43%` | **`92.86%`** (`13.0 / 14`) | `+7.15` pts vs Step 6A (`20/20` live HTTP probes, `49/49` security tests, `21/21` guardrails/chat tests, `0` CVEs across all `3` manifests; `-0.5` for unverified live HTTPS/Docker isolation and `-0.5` for unrotated optional `GROK_API_KEY` + historical repo/doc privacy caveats) |
| **Production Readiness** | `42.86%` | `78.57%` | **`64.29%`** (`9.0 / 14`) | `+21.43` pts vs Step 6A implemented baseline (`local production-mode parity passed`, `0` CVEs, `7/7` SMTP verified, clean GitHub sync `47d13dd`); penalizes blocked Docker Engine build/run (`-1.0`), live HTTPS & Supabase domain redirects (`-1.5`), absent backup cron (`-1.0`), management sign-off (`-1.0`), and partial live UAT / prod `.env` cutover (`-0.5`) |

---

## 8. Step 6B Part 5 Task 5B Git & Documentation Reconciliation (`2026-12-18`)

Executed strictly read-only on Git (`0` stages, commits, pushes, or rewrites):

- **Repository & Commit Reconciliation:** Branch `main` matches `origin/main` at `a5474acd7601e4ffdafd6d960ebbdaca9fcf20c5` (`0` ahead, `0` behind, `17` reachable commits, `213` tracked files), reconciling all commits published after `c9619f9` (`288eb9d` manifest update, `7ca01d7` Task 2–3C reports, `47d13dd` Task 3D backend follow-up fix & `97`-case dataset, `a5474ac` Task 4C/5A report updates & `STEP6B_RELEASE_CLEANUP_REPORT.md` initial commit).
- **Privacy, Secret & Link Audit:**
  - Re-scanned all `213` tracked workspace files + `17` reachable commits (`part5_task5b_scan.py`) and sanitized residual literal session IDs, timestamped backup filenames, and Windows Docker path references in [STEP6B_RELEASE_CLEANUP_REPORT.md](./STEP6B_RELEASE_CLEANUP_REPORT.md), [STEP5_LIVE_INTEGRATION_E2E_REPORT.md](../testing/STEP5_LIVE_INTEGRATION_E2E_REPORT.md), and [SECURITY_CLEANUP_REPORT.md](../security/SECURITY_CLEANUP_REPORT.md).
  - Current Markdown documentation contains `0` credentials, `0` Windows machine paths, `0` personal emails, `0` literal `GRD-` references, `0` literal chat session IDs, `0` backup timestamps, and `0` broken links; all `.env`, `grandora.db`, backups, vector store, `dist*`, `node_modules/`, and cache directories remain Git-ignored.
- **Required vs. Optional Feature Scope:** `Grok` (`GROK_API_KEY`), `Bengali`/`Telugu` secondary response-output preferences, and heavy ML `sentence-transformers` / `torch` ([requirements-ml.txt](../../../backend/requirements-ml.txt)) are documented cleanly as **optional capabilities**, distinct from the verified active core (`Gemini` primary + intra-Gemini fallbacks, `FastLocalEmbedding` `384`D, `English`/`Hindi`/`Odia`, SMTP, SQLite `v7`, Supabase `ES256`).
- **Pending Commit & History Plans:** The `4`-file docs-only commit manifest and optional non-executed isolated `git-filter-repo` history remediation plan are finalized in [FINAL_GITHUB_RELEASE_MANIFEST.md](./FINAL_GITHUB_RELEASE_MANIFEST.md).

---

## 9. Step 6B Part 5 Task 5C: Final UAT Checklist & Release Decision (`2026-12-18`)

- **Final Manual UAT Deliverable:** Created [FINAL_MANUAL_UAT_CHECKLIST.md](../testing/FINAL_MANUAL_UAT_CHECKLIST.md) (`UAT-G1`–`G8` guest lifecycle & cross-tab sessions, `UAT-A1`–`A5` admin console/notifications/RBAC, and `UAT-R1`–`R6` multilingual RAG, history, feedback & mobile/keyboard checks), strictly separating read-only tests from account/DB/live-email mutations and leaving unexecuted interactive tests marked **`PENDING UAT`**.
- **Optional-Capability Rubric Review:** Preserved the official Step 6A weighted scores (`94.20%` Completion, `88.80%` Verified Functionality, `92.86%` Security, `64.29%` Production Readiness) while transparently documenting the `+0.83` weighted point informational sensitivity (`95.03%` / `89.63%`) attributable to `-1.0/18` deductions on optional `Grok`, `Bengali`/`Telugu` script search, and inactive `sentence-transformers`.
- **Release Decision:** **`NO-GO FOR PUBLIC PRODUCTION LAUNCH / CONDITIONAL GO FOR GIT DOC SYNC & STAGING`** — awaiting **Step 6C** (Docker container build/run on a Docker-enabled host, [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md) sign-off, optional `GROK_API_KEY` rotation/removal, manual UAT execution, optional historical Git privacy decision) and **Step 7** (HTTPS TLS reverse proxy, `DEBUG=false`, production `CORS_ORIGINS`, Supabase production redirect URLs, and automated off-host backup cron scheduling).
