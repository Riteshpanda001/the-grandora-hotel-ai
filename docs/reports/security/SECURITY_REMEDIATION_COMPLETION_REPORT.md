# Security Remediation & Git History Cleanup Report (Step 1B) — The Grandora Hotel

**Date:** 2026-12-17  
**Workspace:** `d:/PROJECTS/The Grandora Hotel`  
**Verified Cleaned Clone:** `C:/Users/arjun/.gemini/antigravity/brain/3872edd5-5e11-4024-ad52-52371f127847/scratch/grandora-clean-verify` (`HEAD`: `2efb9bdd2c26652581b342f88400932c84d37c6e`)  
**Remote Target:** `https://github.com/Riteshpanda001/the-grandora-hotel-ai.git` (`refs/heads/main` currently at `05f74ff4c2654b3fe0c0c46fa6487fb97f188031`)  
**Policy Notice:** Zero application logic, UI, SQLite schema/records, `.env` files, or Supabase configurations were altered. **No automatic force-push was executed** pending your explicit approval after reviewing this report.

---

## 1. Executive Summary

- **Updated Security Readiness:** **`82.14%`** (`11.5 / 14` checklist points, rising from `78.57%` after local template sanitization, isolated clone history scrubbing, and `pip-audit` execution; will rise to **`89.29%`** once you revoke the exposed Google App Password and approve force-pushing the cleaned history to `origin/main`).
- **Updated Overall Project Completion:** **`87.42%`** (`88.13%` post force-push & revocation).
- **Regression Baseline Preserved:** **`195 / 195` tests passing** (`121` backend `pytest` + `74` frontend `Vitest`), `0` TypeScript errors, clean production build, SQLite `integrity_check = ok`, `0` FK violations, `1` inquiry preserved, and `45` RAG chunks verified.

---

## 2. Identified Vulnerabilities & Resolved Issues

| Finding | Severity | Action Taken / Current Status |
| :--- | :--- | :--- |
| Literal 16-char Google App Password (`SMTP_PASSWORD`) + mailbox committed in `05f74ff:backend/.env.example` (`origin/main`) | **Critical (`P0`)** | **Sanitized locally** in [backend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.env.example#L80-L87) & **scrubbed from all history** in isolated verification clone (`2efb9bd`). **Pending:** user revocation in Google Security + approved `git push --force-with-lease` to `origin/main`. |
| Historical synthetic DB/JSON/backup files in commit `e4c066c` (`inquiries.db`, `inquiries.json`, `guest_feedback.json`, `5` `.bak` files) | **Medium (`P1`)** | **Purged from all commits** (`820a154`) in isolated verification clone via `git-filter-repo --invert-paths` (`0` remaining hits). |
| Doc example mismatch (`SMTP_ADMIN_EMAIL`) in `EMAIL_SETUP_GUIDE.md` | **Low** | Updated line `21` in [EMAIL_SETUP_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/EMAIL_SETUP_GUIDE.md#L21) to placeholder `your-admin-email@gmail.com`. |
| Python environment CVE visibility gap (`pip-audit` not installed) | **High (`P1`)** | Installed `pip-audit 2.10.1` + `git-filter-repo 2.47.0` (kept **out** of `backend/requirements.txt`) and completed full CVE audit below. |

---

## 3. Sanitized Files & Credential Rotation Status

### Sanitized Files
- [backend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/.env.example#L80-L87): Replaced exposed SMTP values with safe placeholders (`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USE_TLS=true`, `SMTP_USER=your-email@gmail.com`, `SMTP_PASSWORD=your-google-app-password`, `SMTP_FROM_EMAIL=your-email@gmail.com`, `SMTP_ADMIN_EMAIL=your-admin-email@gmail.com`).
- [frontend/.env.example](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/.env.example): Inspected (`16` lines) — placeholders only (`0` real keys).
- [EMAIL_SETUP_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/EMAIL_SETUP_GUIDE.md#L21): Updated `SMTP_ADMIN_EMAIL` example to `your-admin-email@gmail.com`.

### Credential Rotation Status

| Credential | Rotation Status | Required Next Step |
| :--- | :--- | :--- |
| **`SMTP_PASSWORD` (Google App Password exposed in `05f74ff`)** | **PENDING USER REVOCATION** | Revoke immediately under **Google Account → Security → App passwords**; only add a newly generated App Password to `backend/.env` when ready for SMTP. |
| **Default `SECRET_KEY` & `API_KEY` strings (`config.py`)** | **ROTATED** | Live `backend/.env` & `frontend/.env` use unique 256-bit keys (`DEFAULT_INSECURE_*` = `False`). |
| **`GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `GROK_API_KEY`** | **No Git/Bundle Leaks (`0` matches)** | `GROK_API_KEY` remains invalid (`HTTP 400`) and optional; rotate only if re-enabling Grok. |

---

## 4. Secure Local Backup & Asset Verification

- **Offline Sensitive Backup Bundle (Created Outside Workspace):** `d:/PROJECTS/grandora-pre-cleanup-backup.bundle`
  - Verified via `git bundle verify`: **`is okay`**, containing full pre-rewrite history (`05f74ff4c2654b3fe0c0c46fa6487fb97f188031` for `refs/heads/main`, `refs/remotes/origin/main`, `HEAD`).
  - **SECURITY WARNING:** This offline bundle contains the historical exposed App Password and must **never** be uploaded, committed, or shared. Delete securely after confirming GitHub force-push completion if no longer needed.
- **Recorded Remote State:** `origin` = `https://github.com/Riteshpanda001/the-grandora-hotel-ai.git`, `refs/heads/main` = `05f74ff4c2654b3fe0c0c46fa6487fb97f188031`.
- **Untouched Production/Local Assets Verified:**
  - `backend/data/grandora.db`: `PRAGMA integrity_check = ok`, `0` FK violations, `schema v7`, `1` inquiry preserved.
  - `backend/data/backups/`: `grandora.db.bak.*` (`5` files), `grandora.db.pre_restore.1797398209`, `pre_phase3/` (`5` files) intact.
  - `backend/.env` (`32` keys) & `frontend/.env` (`6` keys): intact and ignored by Git.
  - `backend/knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf` & `backend/vector_store/` (`45` chunks, `384`D): intact.

---

## 5. Dependency Vulnerability Audit Results

### Frontend (`npm --prefix frontend audit`)
- **Result:** **`0` vulnerabilities** (`info: 0`, `low: 0`, `moderate: 0`, `high: 0`, `critical: 0`).

### Backend (`python -m pip_audit`)
Scanned `196` installed global Python packages (`229` total advisories across `24` packages in user site-packages). Filtered to the **`86`-package direct + transitive closure of `backend/requirements.txt`**, **`11` packages** carry known advisories *(no automatic upgrades were applied pending compatibility testing)*:

| Package | Installed | Dependency Scope | Advisories | Fixed Version(s) | Sample IDs / Impact & Compatibility Notes |
|---|---|---|---:|---|---|
| **`pyjwt`** | `2.13.0` | **Direct** | `15` | `2.14.0`–`2.15.0` | `PYSEC-2026-4145` (HMAC/asymmetric mix risk — mitigated in `auth.py` by strict `["ES256","RS256"]` allowlist), `PYSEC-2026-4146` (`decode` options mutation when `verify_signature` is false). Upgrade to `>=2.15.0` (low compatibility risk). |
| **`pypdf`** | `6.14.2` | **Direct** | `34` | `>=6.15.0`–`6.21.4` | `PYSEC-2026-3656`, `PYSEC-2026-3655` (crafted PDF `/ToUnicode` & font-width DoS/memory exhaustion). Mitigated here because only admin-curated PDF in `knowledge_base/documents/` is loaded; still upgrade to `>=6.21.4` (test PDF extraction parity). |
| **`cryptography`** | `48.0.0` | Transitive (`pyjwt[crypto]`) | `7` | `48.0.1`–`50.0.0` | `PYSEC-2026-3554` (X.509 name-constraint wildcard bypass), `PYSEC-2026-3552` (PKCS#7 timing/oracle). Upgrade `>=48.0.1` (patch release very low risk; `49/50` check ABI). |
| **`urllib3`** | `2.7.0` | Transitive | `3` | `>=2.8.0` | `PYSEC-2026-4177`, `PYSEC-2026-4176` (streaming HTTP response / HTTPS proxy TLS context edge cases). Upgrade `>=2.8.0` (low risk). |
| **`certifi`** | `2026.5.20` | Transitive | `2` | `>=2026.10.18` | `PYSEC-2026-4320` (emSign ECC Root CA distrust). Safe patch update. |
| **`anyio`** | `4.13.0` | Transitive (`starlette`/`fastapi`/`httpx`) | `2` | `>=4.14.2` | `PYSEC-2026-4025` (IDNA TLS mismatch), `PYSEC-2026-4024` (process-pool stderr pipe). Upgrade `>=4.14.2` alongside Starlette/FastAPI check. |
| **`pyasn1`** | `0.6.3` | Transitive | `10` | `>=0.6.4`–`0.6.5` | `PYSEC-2026-3456`, `PYSEC-2026-3457` (BER/DER OID DoS). Safe patch update `>=0.6.5`. |
| **`pillow`** | `12.2.0` | Transitive (`reportlab` / `sentence-transformers`) | `67` | `12.3.0`–`13.0.0` | `PYSEC-2026-2253`, `PYSEC-2026-2255` (crafted font/image parsing). Upgrade `>=12.3.0`; test `generate_official_pdf.py`. |
| **`filelock`** | `3.29.4` | Transitive (`huggingface-hub`/`torch` via `sentence-transformers`) | `36` | `>=4.0.9`–`4.3.0` | `CVE-2026-112940` (`ReadWriteLock` path handling). Only triggered if HuggingFace `sentence-transformers` downloads models. |
| **`torch`** | `2.12.0` | Transitive (`sentence-transformers`) | `1` | `>=2.13.0` | `PYSEC-2025-194` (`torch.jit.script` memory corruption; unused at runtime since `EMBEDDING_PROVIDER=local` uses TF-IDF). |
| **`setuptools`** | `81.0.0` | Build/tooling | `3` | `>=83.0.0`–`84.1.0` | `PYSEC-2026-3447` (`sdist` manifest exclude edge case). |

*(Note: `13` additional vulnerable packages reported by `pip-audit` — `aiohttp`, `werkzeug`, `pymongo`, `python-socketio`, `python-engineio`, `python-jose`, `ecdsa`, `orjson`, `dnspython`, `langgraph-sdk`, `langsmith`, `multidict`, `pip` — exist in the shared Python 3.14 user environment outside `backend/requirements.txt`.)*

---

## 6. Isolated Git History Rewrite & Verification Results

Performed in isolated clone `scratch/grandora-clean-verify` from offline bundle `d:/PROJECTS/grandora-pre-cleanup-backup.bundle`:
1. **`git-filter-repo` Pass 1 (`--invert-paths`):** Removed `backend/data/guest_feedback.json`, `backend/data/inquiries.json`, `backend/vector_store/inquiries.db`, and `backend/vector_store/inquiries.json.bak.*`.
2. **`git-filter-repo` Pass 2 (`--replace-text`):** Scrubbed the exposed 16-char `SMTP_PASSWORD` literal and `SMTP_*` mailbox lines across all commits using a temporary external rule file immediately overwritten and unlinked afterwards.
3. **Rewritten Commit Chain Verified (`5` commits):**
   - `2efb9bd` `Complete Grandora Hotel AI system with full-stack integration and optimized project structure`
   - `820a154` `Update Something`
   - `81bfeac` `checkpoint: before production improvements`
   - `0c55a60` `Update frontend`
   - `154879f` `Initial commit - Grandora Hotel RAG Backend`
4. **Full Verification on Cleaned Clone:**
   - Exposed `SMTP_PASSWORD` occurrences across ALL commits (`git log --all -p`): **`0`**
   - Historical `.db` / `inquiries.json` / `guest_feedback.json` / `.bak.` paths across ALL commits: **`0`**
   - Vendor tokens (`AIza`, `sk-`, `sbp_`, `ghp_`) across ALL commits: **`0`**
   - `.env` / DB / backup `.gitignore` & `.dockerignore` checks: **PASS**
   - Normalized CRLF-agnostic byte comparison (`cleaned clone HEAD` vs active workspace tracked files): **`0` differences** (`[]`).
   - Production bundle scan (`frontend/dist/*.js`): `0` real secrets (single `'sb_secret_'` string is `@supabase/supabase-js` client-side safety guard).

---

## 7. Regression Verification Results (After Sanitization Edits)

| Verification Command | Outcome | Notes |
|---|---|---|
| `python -m pip check` | **PASS** | `No broken requirements found.` |
| `python -m compileall -q backend/app backend/scripts` | **PASS** | Exit `0` |
| `python -m pytest backend/tests/ -v` | **PASS (`121/121`)** | `34.93s`, `6` expected Starlette/PyJWT test warnings |
| `npm --prefix frontend run lint` (`tsc --noEmit`) | **PASS** | `0` TypeScript errors |
| `npm --prefix frontend test` (`vitest run`) | **PASS (`74/74`)** | `12/12` test files passed in `21.05s` |
| `npm --prefix frontend run build` | **PASS** | `2,146` modules built (`1.65s`) + `tsc -p tsconfig.server.json` |
| `npm --prefix frontend audit` | **PASS** | `0` vulnerabilities |

---

## 8. Updated Readiness Percentages & Remaining Issues

- **Updated Security Readiness:** **`82.14%`** (`11.5 / 14`) now → **`89.29%`** (`12.5 / 14`) immediately once you revoke the exposed App Password and force-push cleaned history (`remaining`: `0.5` backend dependency CVE patch upgrades + `0.5` production HTTPS/TLS deployment).
- **Updated Overall Project Completion:** **`87.42%`** now → **`88.13%`** post revocation & force-push.
- **Remaining Security Issues After History Cleanup:**
  1. Revoke the previously exposed Google App Password in Google Account Security.
  2. Force-push rewritten history to `origin/main` (until executed, commit `05f74ff` remains live on GitHub).
  3. Review & apply compatible minor/patch upgrades for `pyjwt`, `pypdf`, `cryptography`, `urllib3`, `certifi`, `anyio`, `pillow`, and consider removing unused `sentence-transformers` (which eliminates `torch` & `filelock` advisories) from `backend/requirements.txt`.
  4. Production HTTPS TLS reverse proxy + `ENVIRONMENT=production` + management sign-off ([HOTEL_MANAGEMENT_APPROVAL.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/management/HOTEL_MANAGEMENT_APPROVAL.md)).

---

## 9. Exact GitHub Publication Commands (Requires Explicit Approval)

> **Consequences of Rewriting & Force-Pushing History:**  
> Rewriting history changes all commit SHAs (`154879f..05f74ff` → rewritten SHAs ending at `2efb9bd`). Any existing collaborator clones, forks, or local branches based on `05f74ff` must delete and re-clone (or `git fetch origin && git reset --hard origin/main`) instead of merging old commits back in. GitHub may also briefly cache old commit `05f74ff` views/caches until garbage-collected by GitHub Support (another reason revoking the Google App Password first is mandatory).

### Recommended Execution After Your Explicit Approval:
1. First verify the pre-cleanup SHA on GitHub hasn't changed (`05f74ff4c2654b3fe0c0c46fa6487fb97f188031`), then push directly from the already-verified clean clone **or** apply cleanly to `D:\PROJECTS\The Grandora Hotel`:

```powershell
# Option A (Recommended): Push directly from the verified clean clone, then re-sync local workspace .git cleanly
cd "C:\Users\arjun\.gemini\antigravity\brain\3872edd5-5e11-4024-ad52-52371f127847\scratch\grandora-clean-verify"
git remote add origin https://github.com/Riteshpanda001/the-grandora-hotel-ai.git
git push --force-with-lease=refs/heads/main:05f74ff4c2654b3fe0c0c46fa6487fb97f188031 origin main

# Then sync D:\PROJECTS\The Grandora Hotel to match origin/main (preserving .env, data/, vector_store/, untracked reports):
cd "d:\PROJECTS\The Grandora Hotel"
git fetch origin
git checkout -B main origin/main

# Finally, stage & commit the new audit/security reports normally:
git add docs/reports/audit/PROJECT_COMPLETION_PERCENTAGE_REPORT.md docs/reports/security/SECURITY_REMEDIATION_COMPLETION_REPORT.md
git commit -m "Add project completion audit and security remediation reports"
git push origin main
```
