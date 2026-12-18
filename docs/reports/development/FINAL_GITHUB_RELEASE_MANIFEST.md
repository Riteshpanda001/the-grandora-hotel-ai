# Final GitHub Release Manifest & Commit Plan — The Grandora Hotel

**Repository:** `https://github.com/Riteshpanda001/the-grandora-hotel-ai`  
**Step 7A Inventory Date:** `2026-12-18` (reconciled against `067d27b`)  
**Mode:** Strictly Read-Only Git Inventory & Planning (Zero `git add`, `commit`, `push`, `force-push`, history rewrites, deletions, or deployments executed)

---

## 1. Final Live Git State & Commits Published Since `c9619f9` (`2026-12-18`)

Read-only verification confirms `7` commits (**`288eb9d`**, **`7ca01d7`**, **`47d13dd`**, **`a5474ac`**, **`55ef8af`**, **`d8b35c3`**, and **`067d27b`**) were published to `origin/main` after `c9619f9`:

| Git Metric | Observed Value (`2026-12-18`) |
| :--- | :--- |
| **Current Branch** | `main` (`* main 067d27b [origin/main]`) |
| **Local `HEAD`** | `067d27b354c91ede87e1a16e8ed2ccbf2ba534f8` (`Update doc now`) |
| **Remote `origin/main` `HEAD`** | `067d27b354c91ede87e1a16e8ed2ccbf2ba534f8` |
| **Ahead / Behind Count** | **`0` ahead, `0` behind** (`git rev-list --left-right --count HEAD...origin/main`) |
| **Reachable Commits (`origin/main`)** | **`20` commits** (`git rev-list --all --count = 20`) |
| **Total Tracked Files (`git ls-files`)** | **`215` tracked files** (`0` `.env`, `.db`, or backup binaries tracked) |
| **Pending Working Tree Changes** | **Step 7A Documentation Accuracy Updates ONLY** (`DEPLOYMENT_GUIDE.md`, `STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md`, `FINAL_GITHUB_RELEASE_MANIFEST.md`, `FINAL_MANUAL_UAT_CHECKLIST.md`, `STEP6C_MANUAL_UAT_REPORT.md`; **`0`** source, test, config, dependency, or database modifications) |

### Commits Reconciled Since `c9619f9` (Plus Baseline `c9619f9` Chain)

| Commit | Commit Message | Already Published Scope |
| :--- | :--- | :--- |
| **`067d27b`** *(HEAD / origin/main)* | `Update doc now` | **`6` files (`+177 / -50`):** Step 6C Part 4 release reports (`README.md`, `DEPLOYMENT_GUIDE.md`, `STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md`, `FINAL_GITHUB_RELEASE_MANIFEST.md`, `FINAL_MANUAL_UAT_CHECKLIST.md`, `STEP6C_MANUAL_UAT_REPORT.md`). |
| **`d8b35c3`** | `Update Both frontend and doc` | **`6` files (`+749 / -61`):** Step 6C Task 1C-A stale-validation UX fix & regression test (`GuestAuthModal.tsx`, `GuestAuthStep5A.test.tsx`) plus initial `STEP6C_MANUAL_UAT_REPORT.md`, `FINAL_MANUAL_UAT_CHECKLIST.md`, `STEP6B_RELEASE_CLEANUP_REPORT.md`, and `FINAL_GITHUB_RELEASE_MANIFEST.md`. |
| **`55ef8af`** | `Change doc` | **`4` files (`+84 / -87`):** Task 5B privacy sanitizations & reconciliation across `FINAL_GITHUB_RELEASE_MANIFEST.md`, `STEP6B_RELEASE_CLEANUP_REPORT.md`, `SECURITY_CLEANUP_REPORT.md`, and `STEP5_LIVE_INTEGRATION_E2E_REPORT.md`. |
| **`a5474ac`** | `Upadte something` | **`3` files (`+189 / -3`):** Added `STEP6B_RELEASE_CLEANUP_REPORT.md` + updated `STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md` (Task 5A weighted rubric) and `MULTILINGUAL_RAG_VERIFICATION_REPORT.md` (Task 3D & 4C). |
| **`47d13dd`** | `update Backend` | **`4` files (`+466 / -16`):** Step 6B Part 5 Task 3D RAG follow-up entity-anchoring fix & `97`-case benchmark (`rag_pipeline.py`, `retriever.py`, `rag_eval_dataset.json`, `test_rag_assistant_step3.py`). |
| **`7ca01d7`** | `current update` | **`4` files (`+130 / -64`):** Step 6B Part 5 Tasks 2, 3A, 3B, and 3C reports (`SECURITY_AUDIT.md`, `MULTILINGUAL_RAG_VERIFICATION_REPORT.md`, `RESPONSIVE_ACCESSIBILITY_TEST_REPORT.md`, `STEP5_LIVE_INTEGRATION_E2E_REPORT.md`). |
| **`288eb9d`** | `doc update` | **`1` file (`+80 / -60`):** Updated `FINAL_GITHUB_RELEASE_MANIFEST.md`. |
| **`c9619f9`** | `Update report` | **`24` files (`+118 / -111`):** Task 2B documentation privacy & path sanitizations committed cleanly. |
| **`e1f47bb` – `979411d`** | Historical Part 3–4 chain | Step 1D–6B cleanup, `FINAL_GITHUB_RELEASE_MANIFEST.md`, `frontend/package.json` dependency cleanup, and multilingual RAG / UI implementations. |

---

## 2. Final Verification Snapshot, Scores & Optional vs. Required Capabilities

- **Verification Baseline (`2026-12-18`):** `208/208` automated tests (`128` backend `pytest` + `80` frontend `Vitest`), `97/97` deterministic RAG evaluation cases (`78` supported + `19` negative/refusal), `53/53` Playwright responsive checks, `41/41` live HTTP/SSE integration checks, `20/20` live security HTTP probes, live `10/10` unauthenticated Express `HTTP 401` checks, `TestClient` (`get_current_user` override) `9/9` guest `HTTP 403` RBAC checks, `0` CVEs across `requirements.txt`, `requirements-ml.txt`, and `frontend` `npm audit`, SQLite `v7` integrity `ok` (`0` FK violations), `45` vector chunks (`384`D), and live Step 6C Guest Stage A (`UAT-G3`/`G4`/`G8`) + core self-signup & email confirmation (`UAT-G1`/`G2` partial).
- **Step 6C Recalculated Weighted Scores:** Overall Project Completion **`94.20%`** (`148.0/158`), Verified Functionality **`90.78%`** (`143.0/158`, `+1.98` pts vs Task 5A), Security Readiness **`92.86%`** (`13.0/14`), Production Deployment Readiness **`64.29%`** (`9.0/14`).
- **Required vs. Optional Feature Classification:**
  - **Required / Active Core:** React/Vite/Express gateway, FastAPI RAG backend, SQLite v7, Supabase ES256 auth + RBAC, Gemini primary + intra-Gemini fallbacks (`gemini-3.5-flash-lite` / `gemini-flash-lite-latest` / `gemini-3-flash-preview`), `FastLocalEmbedding` (`384`D), English + Hindi + Odia search/generation, and SMTP notifications.
  - **Optional Capabilities (Not Required for Core Production Scope):** `Grok` secondary external provider (`GROK_API_KEY`), `Bengali` & `Telugu` secondary response-output preferences (`SUPPORTED_PREFERRED_LANGUAGES`, without native-script search normalization), and heavy ML `sentence-transformers` / `torch` dependencies in isolated [requirements-ml.txt](../../../backend/requirements-ml.txt).

---

## 3. Pending vs Excluded File Inventory & `.gitignore` Rule Verification

### A. Pending Documentation Changes (Step 7A Evidence & Release Precision Fixes)
1. `M docs/guides/DEPLOYMENT_GUIDE.md` *(Shortest single-host Docker VPS checklist, credential rotation list & portfolio/staging vs production readiness)*
2. `M docs/reports/audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md` *(Clarified `TestClient` vs live HTTP RBAC wording)*
3. `M docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md` *(This Step 7A manifest reconciled against `067d27b`)*
4. `M docs/reports/testing/FINAL_MANUAL_UAT_CHECKLIST.md` *(Clarified `TestClient` vs live RBAC, `067d27b` HEAD, and Portfolio/Staging vs Public Production split)*
5. `M docs/reports/testing/STEP6C_MANUAL_UAT_REPORT.md` *(Clarified `TestClient` RBAC header wording)*

*(Note: `README.md` was already committed in `067d27b` and verified accurate in Step 7A with no additional edit required; all `6` Part 4 files remain eligible if included together after edits.)*

- **Current File & Privacy Scan Results:** `0` API keys, JWTs, or SMTP passwords in code/docs (`backend/tests/*` retains synthetic test stubs only); `0` Windows machine paths, `0` personal emails, `0` literal `GRD-` inquiry refs, `0` literal chat session IDs, `0` literal timestamped backup filenames in Markdown reports; `0` broken Markdown links. *(Pre-existing hotel GM name in [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md) reflects published KB Section `1.1` contact metadata.)*

### B. Excluded Private & Runtime Artifacts (`git status --ignored` Verified)
`.env`, `backend/.env`, `frontend/.env`, `backend/data/grandora.db`, `backend/data/backups/**`, `backend/vector_store/*.npy`, `backend/vector_store/*.json`, `frontend/dist/`, `frontend/dist-server/`, `frontend/node_modules/`, `.pytest_cache/`, `backend/.pytest_cache/`, `__pycache__/`, and `.github/modernize/` remain ignored and excluded (`0` tracked `.env`/DB/backup files; legacy `05f74ff` & `e4c066c` remain unreachable from `HEAD` and `origin/main`).

---

## 4. Proposed Final Commit Manifest (Pending Owner Approval Only)

Since all code fixes (`47d13dd`, `d8b35c3`) and Part 4 docs (`067d27b`) are already published on `origin/main`, only **one documentation commit** of the **Step 7A evidence/deployment clarifications** remains:

```powershell
git add docs/guides/DEPLOYMENT_GUIDE.md `
        docs/reports/audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md `
        docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md `
        docs/reports/testing/FINAL_MANUAL_UAT_CHECKLIST.md `
        docs/reports/testing/STEP6C_MANUAL_UAT_REPORT.md
git commit -m "docs(release): clarify TestClient vs live RBAC evidence and finalize Step 7A handoff"
git push origin main
```

---

## 5. Proposed Targeted Historical Privacy Remediation Plan (Not Executed)

Reachable history across the **`20` commits** on `origin/main` contains **`0` live secrets, `.env` files, or SQLite DB binaries**, but pre-`55ef8af` diffs (`2efb9bd`–`a5474ac`) retain historical literal strings now sanitized forward (test Gmail addresses, test guest name, inquiry refs, synthetic session IDs, backup timestamps, Chrome/workspace/Docker Windows paths):

1. **Pre-Rewrite Backup & Rollback Anchor:** Record `git ls-remote origin refs/heads/main`, export an offline Git bundle outside `<WORKSPACE_ROOT>` (`--all`), and back up `backend/.env`, `frontend/.env`, `backend/data/`, and `backend/vector_store/`.
2. **Commit Clean `HEAD` & Isolated Clone:** Commit Section 4 first so `main` is clean, then clone into an isolated temporary folder outside the workspace.
3. **Targeted `git-filter-repo --replace-text`:** Apply a non-tracked literal replacement file mapping only the residual historical emails, test guest name, `GRD-` references, synthetic session IDs, backup snapshot timestamps, and machine paths across all reachable commits, followed by `git reflog expire --expire=now --all` and `git gc --prune=now --aggressive`.
4. **Source Parity, Security Scan & Regression Gates:** Verify `git diff <PRE_REWRITE_HEAD> <FILTERED_HEAD> -- . ":!docs/"` shows **zero byte changes** across all source, test, config, and manifest files; verify `git fsck --full` and `0` sensitive pattern matches across every commit in rewritten history; run `pytest` (`128/128`) and frontend `lint`/`test`/`build` (`80/80`).
5. **Atomic Force-With-Lease & Workspace Sync:** Push only via `git push --force-with-lease=refs/heads/main:<PRE_REWRITE_REMOTE_SHA> origin main` if approved, then reset the workspace cleanly while preserving all ignored `.env`/DB/backup/vector runtime files. *(Abort and restore from offline bundle if any check fails.)*

---

## 6. Portfolio/Staging vs. Public Production Readiness & Remaining Blockers

- **Portfolio / Private Staging Readiness (`READY / CONDITIONAL GO`):** Clean GitHub source (`215` files, `0` tracked `.env`/DB/secrets), `208/208` automated tests, `97/97` RAG eval, `53/53` Playwright responsive checks, live Guest Stage A & self-signup/verification, and local Express/FastAPI architecture verified.
- **Public Hotel Production Launch (`NO-GO`):** Remains gated behind Docker runtime verification, live HTTPS TLS + fresh production credentials/Supabase URLs, written hotel management sign-off & `DRAFT` removal, off-host backups, and final live UAT cleanup (detailed acceptance gates in [FINAL_MANUAL_UAT_CHECKLIST.md](../testing/FINAL_MANUAL_UAT_CHECKLIST.md#L91-L109)).

| Category | Item & Status | Owner Action Required |
| :--- | :--- | :--- |
| **Pending Docs Commit** | Step 7A Markdown clarifications in working tree (`0` code/DB edits). | Approve Section 4 commit & push to `origin/main`. |
| **Credential Rotation / Removal** | Optional `GROK_API_KEY` set & failing (`400`); local dev `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `SECRET_KEY`, `API_KEY`/`INTERNAL_API_KEY`, `SMTP_PASSWORD` active locally. | Remove or rotate unused `GROK_API_KEY`; provision fresh production keys on the live server without reusing local dev secrets. |
| **Docker Runtime Verification** | **`BLOCKED`** locally — `docker` / `docker compose` CLI not installed on this Windows host. | Run `docker compose --env-file ./frontend/.env config` & `up -d --build` verification on the target stateful Docker Linux VPS / CI runner. |
| **Privacy (Git History)** | Historical diffs prior to `55ef8af` (`2efb9bd`–`a5474ac`) retain scrubbed non-secret strings (`0` live credentials). | *(Optional)* Decide whether to keep current `HEAD` clean forward **or** authorize Section 5 isolated `git-filter-repo` rewrite (`128` pytest + `80` Vitest parity gate). |
| **Production TLS & Env Cutover** | Local prod parity passed (`:13099`/`:18099`), live HTTPS/domain deployment pending. | Provision single-host Docker Compose + Caddy/Nginx TLS (`TRUST_PROXY=true`, SSE `proxy_buffering off;`), production `CORS_ORIGINS`, `DEBUG=false`, Supabase HTTPS redirects, and scheduled off-host backup cron ([DEPLOYMENT_GUIDE.md](../../guides/DEPLOYMENT_GUIDE.md)). |
| **Management Approval & Remaining Live UAT** | Legal pages & KB fields hold `DRAFT`/`PENDING CONFIRMATION`; Stage A (`UAT-G3`/`G4`/`G8`) passed; `UAT-G1`/`G2`/`A1`–`A3`/`R1`–`R3`/`R6` partial; `UAT-G7`/`A5` HTML/`R4` pending. | Sign off [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md), finish `<UAT_GUEST_ACCOUNT_1>` / Step 4B live checks, and remove temporary UAT guest afterward. |
