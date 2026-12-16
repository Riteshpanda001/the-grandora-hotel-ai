# Security Cleanup & Backup Preparation Report — The Grandora Hotel

**Date:** 2026-12-12  
**Scope:** Project directory inspection, `.gitignore` / `.dockerignore` hardening, credential & Git history audit, verified SQLite backup & FK integrity repair, safe cleanup of obsolete files, and full regression verification.

---

## 1. Files Created, Modified, and Removed

### Created
- [SECURITY_CLEANUP_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/security/SECURITY_CLEANUP_REPORT.md) — This report.
- Verified SQLite Backup: `backend/data/backups/grandora.db.bak.1797066972` (gitignored, preserved on disk).

### Modified
- [.gitignore](file:///d:/PROJECTS/The%20Grandora%20Hotel/.gitignore) — Added comprehensive exclusions for `.env*` (`!.env.example`), `node_modules/`, Python caches (`__pycache__/`, `*.py[cod]`, `.pytest_cache/`, `.mypy_cache/`, `.ruff_cache/`), virtual environments (`venv/`, `.venv/`, `env/`, `ENV/`), build outputs (`dist/`, `dist-server/`, `build/`, `*.tsbuildinfo`), logs (`*.log`, `logs/`), private databases (`*.db*`, `*.sqlite*`, `backend/data/`), backups (`*.bak*`, `*.pre_restore*`), `.aistudio/`, and `.tempmediaStorage/`.
- [backend/.gitignore](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.gitignore) — Extended exclusions for `.env*` (`!.env.example`), `data/`, `*.db*`, `*.sqlite*`, `*.bak*`, `*.pre_restore*`, `.mypy_cache/`, `.ruff_cache/`, and temporary files.
- [frontend/.gitignore](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/.gitignore) — Extended exclusions for `.env*` (`!.env.example`), `*.tsbuildinfo`, `.vite/`, `.eslintcache`, `playwright-report/`, `.aistudio/`, `.tempmediaStorage/`, and `Thumbs.db`.
- [backend/.dockerignore](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.dockerignore) — Excluded `.env*` (`!.env.example`), Python caches, virtual environments, logs, `data/`, private SQLite databases, backups, `tests/`, `.git/`, and Docker metadata from backend image build contexts.
- [frontend/.dockerignore](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/.dockerignore) — Excluded `node_modules/`, build outputs (`dist/`, `dist-server/`, `build/`, `*.tsbuildinfo`), `.env*` (`!.env.example`), logs, tests, `.aistudio/`, IDE files, and `.git/` from frontend image build contexts.
- [backend/app/db/database.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/app/db/database.py) — Removed duplicate `import time`, bumped `CURRENT_SCHEMA_VERSION` from `5` to **`6`**, and added `_migration_v6_repair_orphan_chat_sessions()` to preserve historical `chat_messages` rows orphaned prior to strict per-connection foreign-key enforcement.

### Removed (Confirmed Unnecessary Template Files)
- `frontend/metadata.json` — Unused AI Studio scaffold metadata (`0` codebase references).
- `frontend/README.md` — Outdated AI Studio template README referencing deprecated `.env.local` frontend Gemini API key instructions; superseded by root [README.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/README.md).

### Preserved Untouched
- Working configuration files: `backend/.env`, `frontend/.env`.
- Tracked placeholder templates: [backend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.env.example), [frontend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/.env.example).
- Live database and all existing backups: `backend/data/grandora.db` and `backend/data/backups/*`.
- All active room/dining/hotel images (`frontend/src/assets/images/*`, `frontend/public/assets/*`) and fallback knowledge base (`frontend/server/knowledgeBase.ts`).

---

## 2. Security Audit Findings (No Secret Values Exposed)

### Working `.env` Audit
- **`backend/.env`** (`tracked=False`, `ignored=True`):
  - `SECRET_KEY` is still set to the insecure repository default (`length=30`), which is also present in `backend/app/core/config.py` across earlier Git commits (`154879f`, `0c55a60`, `81bfeac`, `e4c066c`).
  - `API_KEY` (`length=33`) matches a legacy placeholder value present in earlier Git commits (`154879f`–`e4c066c`) of `backend/.env.example` / `config.py`. `REQUIRE_API_KEY` is currently `false` for local dev.
  - `GROK_API_KEY` (`length=102`) and `GEMINI_API_KEY` (`length=53`) hold active non-placeholder API credentials on disk (not found in Git history).
- **`frontend/.env`** (`tracked=False`, `ignored=True`):
  - Contains `VITE_SUPABASE_URL` (`length=40`) and `VITE_SUPABASE_PUBLISHABLE_KEY` (`length=46`) — client-safe public publishable configuration only; no backend secret keys or `SUPABASE_SECRET_KEY` are present. `INTERNAL_API_KEY` is not yet configured (required once `REQUIRE_API_KEY=true`).

### Git Tracked Files & History Audit (`4` Commits Scanned)
- **API Keys / Private Keys in Git History:** Zero vendor key prefixes (`AIza...`, `xai-...`, `sk-...`, `sb_secret_...`, PEM headers) or live `GROK_API_KEY` / `GEMINI_API_KEY` values exist in any of the `4` Git commits (`154879f`, `0c55a60`, `81bfeac`, `e4c066c`) or `137` tracked files.
- **Default Strings & Runtime Artifacts in History:**
  - Commit `e4c066c` previously committed legacy inquiry/feedback data files (`backend/vector_store/inquiries.db`, `backend/data/inquiries.json`, `backend/data/guest_feedback.json`, `backend/vector_store/inquiries.json.bak.*`), and commit `0c55a60` committed `.aistudio/` artifacts; these deletions are already staged in the working tree (`D` status).
  - The legacy default `SECRET_KEY` and `API_KEY` strings remain visible in earlier commits (`154879f`–`e4c066c`) and therefore **must never be reused** in production.
- **Git Ignore Verification (`git check-ignore -v`):** Confirmed `backend/.env`, `frontend/.env`, `backend/.env.production`, `backend/data/grandora.db`, `backend/data/backups/test.bak`, `frontend/node_modules`, and `.pytest_cache` are all properly ignored, while `backend/.env.example` and `frontend/.env.example` remain unignored.

---

## 3. Database Integrity & Verified Backup Results

- **Integrity Finding & Non-Destructive Repair:** Initial inspection of `backend/data/grandora.db` detected **`2` foreign-key violations** on `chat_messages` rows (`id` `3` and `4`, session `guest_session_100` from `2026-12-07`), left orphaned prior to Phase 2 per-connection `PRAGMA foreign_keys=ON` enforcement. Because `_validate_backup_database()` rejects any backup containing FK violations, restoring from backups would have failed.
- **Resolution (Schema v6):** Implemented `_migration_v6_repair_orphan_chat_sessions()` in [backend/app/db/database.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/app/db/database.py), creating a locked, tombstoned archived parent record (`deleted_at` set, locked `anon_token_hash`, future archive expiry) for orphaned `chat_messages` without deleting any conversation history.
- **Live DB Verification After Migration:**
  - Schema Version: **`6`** (expected `6`)
  - `PRAGMA integrity_check`: **`ok`**
  - `PRAGMA foreign_key_check`: **`0` violations**
  - Preserved Row Counts: `inquiries=1`, `chat_sessions=1`, `chat_messages=2`, `feedback=0`, `audit_logs=19`, `schema_migrations=6`
- **Verified Backup Created (`DatabaseManager.create_backup()`):**
  - Path: `backend/data/backups/grandora.db.bak.1797066972`
  - Size: `143,360` bytes
  - `DatabaseManager._validate_backup_database()`: **Passed** (`schema_version=6`, `PRAGMA integrity_check=ok`, `PRAGMA foreign_key_check=0 violations`, identical row counts across all tables).

---

## 4. Application Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| **Python Bytecode Compile** | `python -m compileall -q backend/app backend/scripts` | Exit `0` |
| **Backend Test Suite** | `python -m pytest backend/tests/ -v` | **`90 passed`, `0 failed`** (`46.21s`; mocked LLM/auth fixtures) |
| **Frontend TypeScript Check** | `npm --prefix frontend run lint` (`tsc --noEmit`) | Exit `0` (`0` errors) |
| **Frontend Test Suite** | `npm --prefix frontend test` (`vitest run`) | **`19 passed` across `2` files** (`4.32s`) |
| **Frontend Production Build** | `npm --prefix frontend run build` | Exit `0` (`vite build && tsc -p tsconfig.server.json`) |
| **Live Servers (`:8000` & `:3000`)** | `/api/ready`, `/`, `/api/hotel-info`, `/api/health`, `/api/health/knowledge` | Ready `200` (`schema_version: 6`, `45` chunks), Home `200`, Hotel Info `200`, Health `200`, Unauth Diagnostics `401` |

---

## 5. Manual Credential Rotation & Next Actions Required

Do **not** commit or push any credentials. Perform these manual actions outside automated code changes:

1. **Rotate `SECRET_KEY` (`backend/.env`):** Replace the current default value (present in commits `154879f`–`e4c066c`) with a fresh cryptographically random `>=32`-byte string.
2. **Rotate Internal Gateway Key (`API_KEY` in `backend/.env` & `INTERNAL_API_KEY` in `frontend/.env`):** Replace the legacy key string (`length=33`, present in commits `154879f`–`e4c066c`) with a fresh shared secret and set `REQUIRE_API_KEY=true` before staging/production deployment.
3. **Rotate External LLM API Keys (`GEMINI_API_KEY` and `GROK_API_KEY`):** Regenerate fresh keys in Google AI Studio / Google Cloud and xAI Console, update `backend/.env` (or your production secret store), and revoke the old keys before public launch.
4. **Provision Privileged Supabase & SMTP Credentials Securely in Production:** Set `SUPABASE_SECRET_KEY` (server-side only for Admin API / `manage_admin.py`) and `SMTP_*` credentials directly in server environment variables/secrets manager.
5. **Optional Git History Purge (If Repository Will Become Public):** Because commit `e4c066c` contains legacy sample/local JSON/SQLite inquiry files (`inquiries.db`, `inquiries.json`, `guest_feedback.json`), run `git filter-repo` (or BFG) before making a previously private repository public.
