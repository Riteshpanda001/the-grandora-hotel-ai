# Final Security & Git Repository Cleanup Report — The Grandora Hotel

**Assessment Date:** 2026-12-17  
**Repository:** `d:/PROJECTS/The Grandora Hotel` (`origin`: `https://github.com/Riteshpanda001/the-grandora-hotel-ai.git`, branch `main` at `05f74ff`)  
**Policy Compliance:** Strict read-only security assessment. Zero application source files, UI components, `.env` files, active SQLite database (`grandora.db`), backups, Supabase settings, or Git commits/history were modified or rewritten.

---

## 1. Executive Summary & Updated Security Readiness

- **Updated Security Readiness Percentage:** **`78.57%`** (`11.0 / 14` checklist points; down from `85.71%` in the prior audit after discovering an accidentally exposed live Gmail App Password inside `backend/.env.example` pushed in `05f74ff`).
- **Repository Publication Safety:** **NOT SAFE TO PUBLISH PUBLICLY IN CURRENT STATE.**
  1. **Critical Blocker (`P0`):** Commit **`05f74ff`** (currently `HEAD` and already pushed to `origin/main`) contains a **literal 16-character Google App Password** (`SMTP_PASSWORD`, length `19` with spaces) in tracked [backend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.env.example) (lines `84–87`) alongside the hotel Gmail address.
  2. **History Cleanup Required (`P1`):** Commit **`e4c066c`** (`"Update Something"`, `2026-11-29`) still retains deleted legacy JSON/SQLite data files in Git history (`backend/data/guest_feedback.json`, `backend/data/inquiries.json`, `backend/vector_store/inquiries.db`, and `5` `.bak` snapshots).
  3. **Tooling Gaps:** `git-filter-repo` and `pip-audit` are **not installed** in the current environment (Python CVE vulnerability scanning remains unverified; frontend `npm audit` passed with `0` vulnerabilities).

---

## 2. Git Staging Area, Branches & History Inspection

| Item | Observed State |
| :--- | :--- |
| **Active Branch & Remote** | `main` (`HEAD -> main, origin/main` at `05f74ff`) |
| **Branches / Tags / Stashes** | Single local branch `main`, remote `remotes/origin/main`; `0` tags; `0` stashes |
| **Commit History (`5` commits)** | `05f74ff` *(HEAD, `origin/main`)* → `e4c066c` → `81bfeac` → `0c55a60` → `154879f` |
| **Staging & Working Tree (`git status -u`)** | **`0` staged changes** (`git diff --cached` empty); **`0` unstaged modified tracked files**; `1` untracked audit report (`PROJECT_COMPLETION_PERCENTAGE_REPORT.md`) prior to creating this report (`FINAL_SECURITY_AND_GIT_CLEANUP_REPORT.md`). *(All previous development changes were already committed into `05f74ff`.)* |

---

## 3. Historical Data Risk Assessment (`e4c066c`)

All `8` deleted historical files preserved inside commit `e4c066c` were inspected safely in memory without printing personal data:

| Historical File (`e4c066c`) | Size | Record Count | Findings (Zero PII Displayed) | Risk Assessment |
| :--- | ---: | ---: | :--- | :--- |
| `backend/data/guest_feedback.json` | `3,018 B` | `11` | `11` feedback comments, **`0` `user_id` values** (`fb_*` test entries) | **Low** (synthetic/automated concierge feedback test fixture) |
| `backend/data/inquiries.json` | `3,465 B` | `8` | **`8/8` (`100%`) contain synthetic test markers** (`example.com`, `example.in`, 12-char test domain, dummy `+...-98765...`/`555` phone format; `0` `userId`, `0` `adminNotes`) | **Low** (dummy test data) |
| `backend/vector_store/inquiries.db` | `40,960 B` | `42` | **`42/42` (`100%`) contain synthetic test markers** (`example.com`, `example.in`, 12-char test domain, test phone strings; `10` synthetic test `userId` tokens, `0` `adminNotes`) | **Low–Moderate** (dummy/test SQLite table mimicking production schema; should still be scrubbed before public exposure) |
| `backend/vector_store/inquiries.json.bak.1795890808` | `8,041 B` | `17` | `17/17` (`100%`) synthetic test markers (`0` `userId`, `0` `adminNotes`) | **Low** (pre-migration test snapshot) |
| `backend/vector_store/inquiries.json.bak.1795890884` | `11,279 B` | `21` | `21/21` (`100%`) synthetic test markers (`1` synthetic `userId`) | **Low** |
| `backend/vector_store/inquiries.json.bak.1795890941` | `13,429 B` | `25` | `25/25` (`100%`) synthetic test markers (`2` synthetic `userId`) | **Low** |
| `backend/vector_store/inquiries.json.bak.1795891257` | `15,579 B` | `29` | `29/29` (`100%`) synthetic test markers (`3` synthetic `userId`) | **Low** |
| `backend/vector_store/inquiries.json.bak.1795891712` | `21,993 B` | `41` | `41/41` (`100%`) synthetic test markers (`10` synthetic `userId`) | **Low–Moderate** (schema/data snapshot in history) |

**Conclusion:** Inspection confirms the `e4c066c` historical data files contain **dummy automated/integration test fixtures rather than live hotel guest bookings or real customer inquiries**, with zero consumer webmail (`gmail`/`yahoo`/`outlook`) addresses found. Nevertheless, retaining SQLite `.db` and inquiry `.json.bak.*` history in a public repository creates unnecessary exposure and clutter and should be purged via `git-filter-repo`.

---

## 4. Credential Scan Across Working Tree, Templates, Docs & Git History

- **Working Tree Cross-Check (`179` text files vs active `.env` secrets):** **`0` literal matches** of `backend/.env` (`SECRET_KEY`, `API_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `GROK_API_KEY`) or `frontend/.env` (`INTERNAL_API_KEY`) exist in tracked source files, tests, Vite builds, or `docs/`.
- **Vendor Token Prefix Scan Across All `5` Git Commits (`git log --all -p`):**
  - `AIza...` (Google/Gemini): **`0`**
  - `sk-...` (OpenAI): **`0`**
  - `sbp_...` (Supabase CLI): **`0`**
  - `ghp_...` (GitHub PAT): **`0`**
  - `xai-...`: `2` lines inside `llm_service.py` regex redaction code (`05f74ff`) + `1` placeholder line in `backend/.env.example` (`81bfeac`) — **`0` real xAI keys**.
  - `sb_secret_...` / `eyJ...`: solely synthetic unit-test fixtures inside `backend/tests/test_admin_provisioning.py` (`05f74ff`).
- **CRITICAL FINDING — Exposed Credential in `backend/.env.example` (`05f74ff` & `HEAD`):**
  - Lines `84–87` of [backend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.env.example) contain `SMTP_USER`, `SMTP_FROM_EMAIL`, `SMTP_ADMIN_EMAIL` set to the hotel's mailbox and **`SMTP_PASSWORD` set to an actual 16-character Google App Password** (`len=19` with spaces), pushed to `origin/main` in commit `05f74ff`.
  - Meanwhile, `backend/.env` itself currently omits `SMTP_*` keys.
- **Documentation Scan (`docs/` + `README.md` + `backend/README.md`):** **`0` password or key leaks** detected.

---

## 5. Credential Rotation Checklist

| Credential | Exposure Status | Action Required |
| :--- | :--- | :--- |
| **`SMTP_PASSWORD` (Google App Password)** | **CONFIRMED EXPOSED** in `05f74ff:backend/.env.example` (`origin/main`) | **CRITICAL (`P0`) — Revoke immediately** at Google Account → Security → **App passwords**, generate a new App Password stored **only in `backend/.env`** (never `.env.example`), sanitize `backend/.env.example` placeholders, and scrub from Git history. |
| **Default `SECRET_KEY` & `API_KEY` strings (`config.py`)** | Legacy placeholder literals visible in `154879f–e4c066c` & fallback constants | **ALREADY ROTATED** in live `backend/.env` & `frontend/.env` (`64`-hex internal key + `REQUIRE_API_KEY=true`). Never reuse legacy default strings in production. |
| **`GROK_API_KEY`** | **Not leaked in Git**; previously failed live xAI validation (`HTTP 400`) | **Optional Rotate (`P2`)** in xAI Console only if enabling Grok as secondary LLM provider. |
| **`GEMINI_API_KEY` & `SUPABASE_SECRET_KEY`** | **`0` leaks** found in Git history, `.env.example`, or bundles | Keep strictly inside `backend/.env` / server secret store; periodic rotation optional best practice. |
| **`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`** | Public client-safe keys (intentionally bundled in SPA, protected by RLS/Auth) | Keep client-safe only; never elevate permissions. |

---

## 6. `.gitignore` and `.dockerignore` Verification

- **`.gitignore` (root + `backend/.gitignore` + `frontend/.gitignore`):** Verified with `git check-ignore -v`:
  - `backend/.env` → **Ignored** (`backend/.gitignore:34`)
  - `frontend/.env` → **Ignored** (`frontend/.gitignore:18`)
  - `backend/data/grandora.db` → **Ignored** (`backend/.gitignore:57`)
  - `backend/data/backups/grandora.db.bak.1797398018` → **Ignored** (`backend/.gitignore:57`)
  - `backend/vector_store/grandora_embeddings.npy` → **Ignored** (`backend/.gitignore:60`)
  - `backend/vector_store/grandora_index.json` → **Ignored** (`backend/.gitignore:61`)
  - `backend/.env.example` & `frontend/.env.example` → **Tracked** (templates preserved intentionally; requires placeholder sanitization for `backend/.env.example`).
- **`.dockerignore` (`backend/.dockerignore` & `frontend/.dockerignore`):** Both exclude `.env*` (`!.env.example`), caches, logs, virtualenvs, `node_modules/`, `dist/`, `dist-server/`, `data/`, DBs, backups, tests, and `.git/`. *(No root `.dockerignore` is needed because `docker-compose.yml` uses per-service contexts `./backend` and `./frontend`.)*

---

## 7. Dependency Vulnerability Audits

| Ecosystem | Command | Outcome | Finding |
| :--- | :--- | :--- | :--- |
| **Python (`backend/`)** | `python -m pip_audit` | **TOOL UNAVAILABLE** | `No module named pip_audit`. Python package CVEs are **not verified** (`python -m pip check` passes for dependency consistency only). Install with `python -m pip install pip-audit` once approved. |
| **Node.js (`frontend/`)** | `npm --prefix frontend audit` | **PASS (`0` vulnerabilities)** | `info: 0`, `low: 0`, `moderate: 0`, `high: 0`, `critical: 0`. |

---

## 8. Updated Security Readiness Percentage Calculation (`78.57%`)

Re-evaluated strictly under the 14-requirement Security rubric from [PROJECT_COMPLETION_PERCENTAGE_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/PROJECT_COMPLETION_PERCENTAGE_REPORT.md):

| # | Security Control | Points | Verified | Status / Evidence |
|---:|---|---:|---:|---|
| 1 | Environment & `.env.example` secret separation | **0.0** | `1.0` | **Failed:** Live `SMTP_PASSWORD` committed in `backend/.env.example` (`05f74ff`) |
| 2 | Production bundle hygiene (`frontend/dist/`) & log redaction (`SensitiveDataFilter`) | 1.0 | 1.0 | `0` backend keys in bundle; redaction verified |
| 3 | Supabase ES256 JWKS verification (no HS256 default fallback) | 1.0 | 1.0 | Verified (`test_security_hardening.py` + live JWKS `200`) |
| 4 | Authoritative RBAC (`app_metadata.role` only) | 1.0 | 1.0 | Verified (`test_auth_rbac.py`, `test_admin_provisioning.py`) |
| 5 | Guest inquiry & chat session isolation + tombstones | 1.0 | 1.0 | Verified (`test_inquiry_claim_step5c.py`, `test_security_hardening.py`) |
| 6 | Parameterized SQL + CSV formula neutralization | 1.0 | 1.0 | Verified (`test_audit_health_step6d.py`) |
| 7 | XSS, prompt-injection delimiters, CSRF & `HttpOnly` cookies | 1.0 | 1.0 | Verified (`Gateway.test.ts`, `test_security_hardening.py`) |
| 8 | Input validation & `1 MiB` body limit (`413`) | 1.0 | 1.0 | Verified across Express & FastAPI |
| 9 | Rate limiting & `X-Forwarded-For` proxy validation | 1.0 | 1.0 | Verified (`test_security_hardening.py`) |
| 10 | Non-root Docker containers & `.dockerignore` isolation | 1.0 | 1.0 | Verified (`Dockerfile`, `docker-compose.yml`) |
| 11 | Dependency vulnerability audit (`npm audit` + `pip-audit`) | 0.5 | 0.0 | `npm audit`: `0` vulns; `pip-audit` unavailable / unrun |
| 12 | Git working-tree exclusion (`.env`, `grandora.db`, backups untracked) | 1.0 | 1.0 | Verified (`git check-ignore -v` + `git ls-files`) |
| 13 | Git history hygiene (`e4c066c` data artifacts + `05f74ff` SMTP secret) | **0.0** | `1.0` | Blocked until `git-filter-repo` purge + force-push |
| 14 | Production HTTPS TLS, HSTS & `Secure` cookies | 0.5 | 0.0 | Code-ready for `ENVIRONMENT=production`; not deployed behind HTTPS yet |
| **Total** | **`14` Requirements** | **11.0 / 14 (`78.57%`)** | **12.0 / 14 (`85.71%`)** | Updated Security Readiness = **`78.57%`** |

---

## 9. Safe Preservation & Local Backup Plan Before History Rewriting

1. **Preserve Active Runtime Files Outside Git:** Confirm `.env`, SQLite DB, backups, and vector store are intact (verified today: `grandora.db` `integrity_check = ok`, `0` FK violations, `1` inquiry preserved; `backend/data/backups/` contains `5` `.bak`, `1` `.pre_restore`, and `pre_phase3/`; `backend/vector_store/` has `45` chunks).
2. **Preserve Untracked / Uncommitted Workspace Work (`git stash` if needed later):**
   - Currently `0` staged / `0` modified tracked files exist, and `2` untracked reports sit in `docs/reports/` (note: commit any approved local report/template fixes or stash them cleanly into a temporary patch before rewriting history).
   - Take a full mirror zip/copy of `D:\PROJECTS\The Grandora Hotel` (including `.git/`, `.env`, `backend/data/`, `backend/vector_store/`) AND run `git bundle create ../grandora-pre-filter-backup.bundle --all` as a reversible offline recovery backup before running `git-filter-repo`.

---

## 10. Exact Recommended Git & Remediation Commands (Requires User Approval)

*(Do **not** execute automatically — `git-filter-repo` and `pip-audit` must first be installed after approval, and the exposed App Password must be revoked first.)*

### Step A — Revoke Credential & Fix `backend/.env.example` (Do First)
1. **Revoke the exposed Google App Password** in Google Account → Security → **App passwords**.
2. Create a **new** App Password and place it **only inside `backend/.env`** (if enabling live SMTP notifications).
3. Replace lines `84–87` in [backend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.env.example) with neutral placeholders (`your-hotel-email@gmail.com`, `your-16-char-google-app-password`, `your-admin-email@gmail.com`).

### Step B — Create Local Backups & Install Tooling
```powershell
# 1. Atomic SQLite DB backup
python -c "import sys; sys.path.insert(0, 'backend'); from app.db.database import DatabaseManager; print(DatabaseManager().create_backup())"

# 2. Reversible full Git bundle backup outside repo folder
git bundle create ..\grandora-repo-backup.bundle --all

# 3. Install git-filter-repo and pip-audit (requires network + approval)
python -m pip install git-filter-repo pip-audit
```

### Step C — Scrub `e4c066c` Historical Data Files & `05f74ff` Exposed App Password
```powershell
# 1. Remove historical inquiry/feedback JSON/SQLite snapshots from all commits
git filter-repo --force `
  --path backend/data/guest_feedback.json `
  --path backend/data/inquiries.json `
  --path backend/vector_store/inquiries.db `
  --path-glob "backend/vector_store/inquiries.json.bak.*" `
  --invert-paths

# 2. Scrub the exposed 16-char SMTP_PASSWORD literal across all commits in Git history
# Create a temporary replacements file OUTSIDE the repo (e.g. ..\secrets-replace.txt) containing:
# literal:<EXPOSED_APP_PASSWORD>==>your-16-char-google-app-password
# literal:thegrandorahotel@gmail.com==>your-hotel-email@gmail.com
git filter-repo --force --replace-text ..\secrets-replace.txt
Remove-Item ..\secrets-replace.txt -Force

# 3. Re-add origin remote (git-filter-repo removes remotes as a safety guard), verify, and force-push ONLY after review
git remote add origin https://github.com/Riteshpanda001/the-grandora-hotel-ai.git
git log --all --oneline --stat
# After verifying clean history:
git push --force-with-lease origin main

# 4. Run Python CVE dependency scan
python -m pip_audit -r backend/requirements.txt
```

---

## 11. Active Assets Verification (Intact After Audit)

- **`backend/data/grandora.db`:** `PRAGMA integrity_check = ok`, `0` FK violations, `1` preserved inquiry, schema `v7`.
- **`backend/data/backups/`:** `grandora.db.bak.*` (`5` files), `grandora.db.pre_restore.1797398209`, and `pre_phase3/` (`5` files) intact.
- **`backend/.env` & `frontend/.env`:** Intact (`32` and `6` keys respectively), ignored by Git.
- **`backend/vector_store/`:** `grandora_embeddings.npy`, `grandora_index.json`, and `store_info.json` (`45` chunks) intact.

---

## 12. Remaining Actions Requiring Explicit User Approval

1. **Revoke the exposed Google App Password** in Google Account Security settings (cannot be automated safely).
2. **Approve editing `backend/.env.example`** to restore placeholder `SMTP_*` values (`lines 84–87`).
3. **Approve installing `git-filter-repo` and `pip-audit`**, running the history rewrite commands against `e4c066c` and `05f74ff`, and executing `git push --force-with-lease origin main` to update GitHub `origin/main` cleanly.
4. **Confirm whether any `SMTP_*` keys should be placed into `backend/.env`** for live inquiry email notifications.
