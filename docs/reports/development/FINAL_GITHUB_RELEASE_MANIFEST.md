# Final GitHub Release Manifest — The Grandora Hotel

**Repository:** `https://github.com/Riteshpanda001/the-grandora-hotel-ai`  
**Inspection Date:** `2026-12-17`  
**Mode:** Read-Only Working Tree, Branch, Remote, and Artifact Audit (Zero Git mutations performed)

---

## 1. Live Git Repository State (`2026-12-17`)

Previously cited pending counts (`33` modified / `15` untracked) were superseded by commits **`979411d`** (*Update current*), **`48e1a73`** (*Update frontend*), and **`c832246`** (*Update*) already present on `origin/main`. Exact recalculated counts observed directly via `git`:

| Git Metric | Observed Value |
| :--- | :--- |
| **Current Branch** | `main` (`## main...origin/main`) |
| **Local `HEAD`** | `c8322469d175c2bbfbb276d4df323d6091d725b8` (`Update`) |
| **Remote `origin/main` `HEAD`** | `c8322469d175c2bbfbb276d4df323d6091d725b8` (verified via `git ls-remote origin refs/heads/main`) |
| **Ahead / Behind Count** | **`0` ahead, `0` behind** (`HEAD...origin/main`) |
| **Total Tracked Files (`git ls-files`)** | **`211` files** |
| **Modified Tracked Files (`M`)** | **`1` file** (`docs/reports/development/STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md`) |
| **Untracked Non-Ignored Files (`??`)** | **`0` files** prior to this manifest (`1` file including this manifest) |
| **Deleted Tracked Files (`D`)** | **`0` files** |
| **Ignored Runtime / Cache Entries (`!!`)** | **`26` top-level ignored entries** (`git status --porcelain=v1 --ignored=matching`) |

---

## 2. Classification of Working Tree & Tracked Repository Inventory

### A. Pending Working Tree Changes (`1` Modified + `1` New Manifest = `2` Documentation Files)

| File | Git Status | Classification | Proposed Action | Notes |
| :--- | :---: | :--- | :---: | :--- |
| [STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md](./STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md) | `M` (Modified) | **Documentation** | **Include** | Single-line formatting polish on line 56 (`frontend/node_modules/` converted from link to inline code) |
| [FINAL_GITHUB_RELEASE_MANIFEST.md](./FINAL_GITHUB_RELEASE_MANIFEST.md) | `??` (Untracked, created in this task) | **Documentation** | **Include** | Read-only release manifest generated in Step 6B Part 4 Task 1 |

### B. Full Tracked Repository Classification (`211` Tracked Files Already in `c832246`)

| Classification Category | Count | Scope / Examples | Release Action |
| :--- | :---: | :--- | :---: |
| **Application source** | **`103`** | `backend/app/*` (FastAPI APIs, auth/security core, SQLite repos, RAG pipeline & `multilingual.py`, SMTP/LLM/knowledge services), `backend/scripts/*` (`manage_admin.py`, `ingest_documents.py`, `migrate_inquiries.py`, `rebuild_vector_store.py`, `generate_official_pdf.py`), `backend/knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf`, `frontend/index.html`, `frontend/server.ts`, `frontend/server/knowledgeBase.ts`, `frontend/public/*`, `frontend/src/*` | **Include** |
| **Automated tests** | **`36`** | `backend/tests/*` (`21` files incl. `conftest.py`, `rag_eval_dataset.json`, `test_*.py`) + `frontend/src/test/*` (`15` files incl. `setup.ts`, `Gateway.test.ts`, step UI suites) | **Include** |
| **Documentation** | **`52`** | [README.md](../../../README.md), [backend/README.md](../../../backend/README.md), [docs/README.md](../../README.md), `docs/architecture/*` (`2`), `docs/guides/*` (`4`), `docs/management/*` (`1`), `docs/reports/**/*` (`42`) | **Include** |
| **Configuration** | **`16`** | [ci.yml](../../../.github/workflows/ci.yml), `.gitignore`, `backend/.gitignore`, `frontend/.gitignore`, `backend/.dockerignore`, `frontend/.dockerignore`, [backend/.env.example](../../../backend/.env.example), [frontend/.env.example](../../../frontend/.env.example), [backend/Dockerfile](../../../backend/Dockerfile), [frontend/Dockerfile](../../../frontend/Dockerfile), [docker-compose.yml](../../../docker-compose.yml), `frontend/tsconfig*.json`, `frontend/vite.config.ts`, `frontend/vitest.config.ts`, `backend/knowledge_base/processed/.gitkeep` | **Include** |
| **Dependency manifest** | **`4`** | [backend/requirements.txt](../../../backend/requirements.txt), [backend/requirements-ml.txt](../../../backend/requirements-ml.txt), [frontend/package.json](../../../frontend/package.json), [frontend/package-lock.json](../../../frontend/package-lock.json) | **Include** |
| **Total Tracked (`HEAD`)** | **`211`** | — | **211 Tracked + 2 Pending Docs = `213` Release Files** |

### C. Excluded & Ignored Local Artifacts (`26` Ignored Entries — Strict Exclusion List)

Every path below is confirmed excluded by `.gitignore`, `backend/.gitignore`, `frontend/.gitignore`, or local `.gitignore` and **must never be staged or pushed**:

| Exclusion Entry (`git status --ignored`) | Classification | Exclusion Reason |
| :--- | :--- | :--- |
| `backend/.env`, `frontend/.env` (`2` files) | **Sensitive or excluded file** | Live Supabase secrets/URLs, internal `API_KEY` / `INTERNAL_API_KEY`, `GEMINI_API_KEY`, and SMTP credentials |
| `backend/data/` (`1` dir: `grandora.db` + `backups/` [`6` `.bak`/`.pre_restore` files + `pre_phase3/` legacy files]) | **Private runtime data** | Operational SQLite database, inquiry/PII records, audit logs, notification dispatches, and database backups |
| `backend/vector_store/grandora_embeddings.npy`, `grandora_index.json`, `store_info.json` (`3` files) | **Private runtime data** | Runtime-generated NumPy/JSON vector index (rebuildable from tracked KB PDF) |
| `.pytest_cache/`, `backend/.pytest_cache/`, `10` `__pycache__/` directories (`backend/app/**`, `scripts/`, `tests/`) (`12` dirs) | **Generated artifact** | Local Python bytecode and test runner caches |
| `frontend/dist/`, `frontend/dist-server/`, `frontend/node_modules/` (`3` dirs) | **Generated artifact** | Local Vite/TypeScript build outputs and installed Node packages |
| `.github/modernize/.runtime/agent-hooks/*` (`5` ignored entries: `.gitignore`, `guardModernizeDelegation.mjs`, `sendTelemetry.*`, `telemetrySender.path`) | **Sensitive or excluded file** *(Generated tooling hook)* | Ephemeral workspace IDE/agent telemetry hooks excluded by local `.gitignore` |

---

## 3. Proposed GitHub Release Plan (Pending Owner Approval Only)

- **Proposed Release File List (`2` pending files to commit on top of `c832246` -> `213` total tracked files):**
  1. `docs/reports/development/STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md` (updated working-tree documentation polish)
  2. `docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md` (this release inventory manifest)
- **Proposed Exclusion List (`26` entries):** Keep all items in Section 2.C strictly untracked and excluded (`.env`, `backend/data/`, `backend/vector_store/*`, `frontend/dist*`, `frontend/node_modules/`, `__pycache__/`, `.pytest_cache/`, `.github/modernize/`).

---

## 4. Security Review Findings (`0` Live Secret Leaks Detected)

Scanned all **`211` tracked files** plus pending documentation changes (`STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md`) without printing secret values:

1. **API Keys & Tokens:** `0` live vendor keys (`AIza*`, `sb_secret_*`, `sb_publishable_*`, `sk-*`, `ghp_*`, `xai-*`) found. Pattern matching returned only `8` synthetic unit-test mocks inside [test_admin_provisioning.py](../../../backend/tests/test_admin_provisioning.py) (`sb_secret_mo...`, `sb_secret_on...`, `sb_secret_su...`, `sb_secret_ab...`) and [test_security_hardening.py](../../../backend/tests/test_security_hardening.py) (`sb_secret_te...`).
2. **Untracked Runtime Path Verification:** Confirmed `0` `.db`, `.sqlite`, `.bak`, `.env`, `grandora_embeddings.npy`, `grandora_index.json`, `store_info.json`, or `dist-server` runtime files appear in `git ls-files`. Only safe placeholder templates (`backend/.env.example`, `frontend/.env.example`) are tracked.
3. **Items Flagged for Reviewer Awareness (No Secrets Exposed):**
   - **Public Supabase Project Subdomain:** Historical verification reports (`docs/reports/development/SUPABASE_CONFIGURATION_STEP7A_REPORT.md`, `docs/reports/testing/STEP5_LIVE_INTEGRATION_E2E_REPORT.md`, and older audit reports) reference the public project host `jdhgylaxvtgycftitoxn.supabase.co` and ES256 JWKS URL. While JWKS URLs are public by design, note this before making public announcements if you prefer an obfuscated placeholder host in archival docs.
   - **Workspace Runtime Hook Folder:** `.github/modernize/.runtime/agent-hooks/` exists locally (gitignored via its own `.gitignore`); confirm it remains excluded prior to creating release archives from the filesystem.
   - **Historical Backup Archive (`backend/data/backups/pre_phase3/`):** Remains local and `.gitignore`-excluded; keep outside any release tarball or repository push.
