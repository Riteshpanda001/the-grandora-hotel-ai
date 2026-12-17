# Final GitHub Release Manifest & Commit Plan — The Grandora Hotel

**Repository:** `https://github.com/Riteshpanda001/the-grandora-hotel-ai`  
**Task 3 Final Inventory Date:** `2026-12-17` (inspected against `c9619f9`)  
**Mode:** Strictly Read-Only Git Inventory & Planning (Zero `git add`, `commit`, `push`, `force-push`, history rewrites, deletions, or deployments executed)

---

## 1. Final Live Git State & Newly Published Commits (`2026-12-17`)

Read-only verification confirms two additional commits (**`e1f47bb`** and **`c9619f9`**) were published to `origin/main` after Task 2 (`e050851`), bringing all Task 2B documentation privacy cleanups cleanly into `origin/main`:

| Git Metric | Observed Value |
| :--- | :--- |
| **Current Branch** | `main` (`## main...origin/main`) |
| **Local `HEAD`** | `c9619f95afe6169d6eb756c2232e8209e6c55ba1` (`Update report`) |
| **Remote `origin/main` `HEAD`** | `c9619f95afe6169d6eb756c2232e8209e6c55ba1` (`git ls-remote origin refs/heads/main`) |
| **Ahead / Behind Count** | **`0` ahead, `0` behind** (`git rev-list --left-right --count HEAD...origin/main`) |
| **Reachable Commits (`origin/main`)** | **`13` commits** (`git rev-list --all --count = 13`) |
| **Total Tracked Files (`git ls-files`)** | **`212` files** (`0` untracked, `0` deleted) |
| **Pending Working Tree Changes** | **`1` modified tracked file ONLY:** `docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md` (strictly this Task 3 manifest update; `0` code/config/test/DB edits) |

### Already Published Commits (Recent Chain on `origin/main`)

| Commit | Timestamp (`+0530`) | Author Identity | Commit Message | Already Published Scope |
| :--- | :---: | :--- | :--- | :--- |
| **`c9619f9`** *(new)* | `2026-12-17 23:31:01` | `<GIT_AUTHOR_IDENTITY>` | `Update report` | **`24` files** (`+118 / -111`): All Task 2B documentation privacy & path sanitizations committed cleanly. |
| **`e1f47bb`** *(new)* | `2026-12-17 23:22:21` | `<GIT_AUTHOR_IDENTITY>` | `Update again doc` | **`1` file** (`+56 / -51`): Task 2 update to `FINAL_GITHUB_RELEASE_MANIFEST.md`. |
| **`e050851`** | `2026-12-17 23:15:53` | `<GIT_AUTHOR_IDENTITY>` | `Update doc` | **`2` files**: Initial Task 1 manifest + line-56 polish in `STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md`. |
| **`c832246`** | `2026-12-17 23:12:00` | `<GIT_AUTHOR_IDENTITY>` | `Update` | **`2` files**: Added `STEP6B_DOCUMENTATION_DEPENDENCY_CLEANUP_REPORT.md` + `frontend/package.json` newline. |
| **`48e1a73`** | `2026-12-17 23:07:47` | `<GIT_AUTHOR_IDENTITY>` | `Update frontend` | **`2` files**: Step 6B Part 3 Task 2 `frontend/package.json` & `package-lock.json` cleanup. |
| **`979411d`** | `2026-12-17 22:58:36` | `<GIT_AUTHOR_IDENTITY>` | `Update current` | **`76` files**: Step 1D–6B backend multilingual RAG, frontend UI/UX, and documentation cleanup. |

---

## 2. Pending vs Excluded File Inventory & `.gitignore` Rule Verification

### A. Pending Documentation Changes (`1` File Only)
- `M docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md` — **Documentation** (`0` application source, test, configuration, dependency, or database modifications).

### B. Excluded Private & Runtime Artifacts (`26` Ignored Entries Verified via `git check-ignore -v`)

| Local Path / Pattern | Classification | Verified Ignore Rule |
| :--- | :--- | :--- |
| `.env` | Sensitive / Excluded | `.gitignore:18:**/.env` |
| `backend/.env` | Sensitive / Excluded | `backend/.gitignore:34:.env` |
| `frontend/.env` | Sensitive / Excluded | `frontend/.gitignore:18:.env` |
| `backend/data/grandora.db` | Private runtime data | `backend/.gitignore:57:data/` |
| `backend/data/backups/**` (`pre_phase3/`, `6` DB snapshots) | Private runtime data | `backend/.gitignore:57:data/` |
| `backend/vector_store/grandora_embeddings.npy` | Private runtime data | `backend/.gitignore:60:vector_store/*.npy` |
| `backend/vector_store/grandora_index.json`, `store_info.json` | Private runtime data | `backend/.gitignore:61:vector_store/*.json` |
| `frontend/dist/`, `frontend/dist-server/` | Generated artifact | `frontend/.gitignore:6–7` |
| `frontend/node_modules/` | Generated artifact | `frontend/.gitignore:2:node_modules/` |
| `.pytest_cache/`, `backend/.pytest_cache/`, `10` `__pycache__/` dirs | Generated artifact | `.gitignore:30`, `backend/.gitignore:3,68` |
| `.github/modernize/.runtime/agent-hooks/*` (`5` hook files) | Excluded tooling hook | `.github/modernize/.runtime/agent-hooks/.gitignore:1:*` |

*(Confirmed legacy commits `05f74ff` & `e4c066c` remain unreachable from `origin/main` and `HEAD`, and `0` `.bundle` files exist inside the workspace.)*

---

## 3. Explicit File-Level Commit Plan (Pending Owner Approval Only)

Since all code, dependency, and Task 2B documentation cleanups are already published at `c9619f9`, only **one commit** of **`1` documentation file** remains:

1. **Included File (`1`):** `docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md` *(Documentation)*
2. **Excluded Files (`26` entries):** Keep all `.env`, `backend/data/`, `backend/vector_store/*`, `dist*`, `node_modules/`, Python caches, and `.github/modernize/` entries strictly excluded.
3. **Proposed Commit Message & Commands (Do Not Execute Without Approval):**
   ```powershell
   git add docs/reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md
   git commit -m "docs(release): finalize GitHub release manifest and history sanitization plan"
   git push origin main
   ```

---

## 4. Proposed Separate Git History Sanitization Plan (Pending Owner Approval Only)

Commits prior to `c9619f9` on `origin/main` (`2efb9bd`, `5d83d24`, `979411d`, `e050851`, `e1f47bb`) retain historical diff strings scrubbed forward in `c9619f9` (test Gmail addresses, test guest name, inquiry references, conversation UUIDs, Chrome/workspace paths, and timestamped backup filenames). **Zero API keys, passwords, `.env` files, or SQLite DBs exist in `origin/main`.** Rewriting history is therefore optional and strictly requires explicit owner approval:

1. **Pre-Rewrite Backup & Rollback Anchor:**
   - Record remote rollback SHA (`git ls-remote origin refs/heads/main`) and create an offline Git bundle outside the workspace (`<OFFLINE_BACKUP_DIR>/grandora-pre-rewrite.bundle --all`) plus offline copies of `backend/.env`, `frontend/.env`, `backend/data/`, and `backend/vector_store/`.
2. **Commit Clean `HEAD` & Clone Isolated Workspace:**
   - Ensure the pending Task 3 manifest edit is committed first (`clean` working tree), then clone the repository into an isolated scratch folder outside `<WORKSPACE_ROOT>`.
3. **Targeted `git-filter-repo` Rewrite (`--replace-text`):**
   - Supply a non-tracked literal replacement file mapping only the historical test Gmail addresses, test guest name, inquiry references, conversation UUIDs, developer paths, and backup snapshot filenames across all reachable commits (`13` commits), then run `git reflog expire --expire=now --all` and `git gc --prune=now --aggressive` in the isolated clone.
4. **Source Parity, Secret Scan & Regression Verification:**
   - **Source Parity Check:** Run `git diff <PRE_REWRITE_HEAD_TREE> <FILTERED_HEAD_TREE> -- . ":!docs/"` to prove **zero byte changes** across all `103` application source files, `36` test files, `16` config files, and `4` dependency manifests (and confirm `git diff` across `docs/` matches only intended literal replacements if any diff remains vs `c9619f9`).
   - **Security Scan & Integrity:** Run `git fsck --full`, verify `FORBIDDEN_REACHABLE_PATHS == []`, and run the history scanner confirming **`0` secrets and `0` residual private identifiers** across every commit in rewritten history.
   - **Automated Tests:** Execute `python -m pytest backend/tests/ -q` (`127/127`) and frontend `lint`/`test`/`build` (`79/79`) inside the isolated clone.
5. **Controlled Publication & Workspace Sync:**
   - Verify remote `refs/heads/main` still equals the recorded `<PRE_REWRITE_REMOTE_SHA>`, push only via `git push --force-with-lease=refs/heads/main:<PRE_REWRITE_REMOTE_SHA> origin main`, and reset the local workspace to match `origin/main` while preserving all `.gitignore`-excluded runtime assets (`backend/.env`, `frontend/.env`, `backend/data/`, `backend/vector_store/`). *(If verification fails at any step, abort without pushing and restore from the offline bundle.)*

---

## 5. Remaining Security, Privacy & Production Blockers

| Category | Item & Status | Owner Action Required |
| :--- | :--- | :--- |
| **Privacy (Git History)** | Historical diffs in commits `2efb9bd`–`e1f47bb` on `origin/main` retain scrubbed test emails, guest name, inquiry refs, conversation UUIDs, and dev paths (`0` live credentials). | Decide whether to leave non-secret historical diffs intact or authorize the Section 4 isolated `git-filter-repo` rewrite. |
| **Pending Manifest Commit** | `FINAL_GITHUB_RELEASE_MANIFEST.md` modified in working tree (`1` file). | Review and approve Section 3 commit & push (`c9619f9` -> clean `main`). |
| **Security & Production Env** | Docker/CI configs validated; production deployment not executed yet. | Deploy behind HTTPS reverse proxy (`proxy_buffering off;` on `/api/chat/stream`), build with `docker compose --env-file ./frontend/.env up -d --build`, enforce `ENVIRONMENT=production`, `DEBUG=false`, `REQUIRE_API_KEY=true`, non-wildcard HTTPS `CORS_ORIGINS`, `TRUST_PROXY=true`, and add production HTTPS redirects in Supabase Auth. |
| **Operational Backups** | Host-level recurring volume backups not scheduled. | Configure external scheduled backups for `grandora_data` and `grandora_vector_store` Docker volumes. |
| **Management Sign-Off** | Legal pages (`/privacy-policy`, `/terms`, `/inquiry-policy`) and KB notes carry `DRAFT`. | Review and finalize items listed in [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md). |
| **Optional Live UAT** | Automated/mocked guest portals (`79` frontend tests) & Step 4B email templates pass; live interactive self-signup/email-change/cross-tab-logout & live inbox check of Step 4B templates unexecuted per non-send rule. | Run manual guest UAT checklist and optionally authorize one disposable live email-template test if needed. |

---

## 6. Actions Requiring Explicit Owner Approval

1. **Approve Section 3 Commit & Push** of [FINAL_GITHUB_RELEASE_MANIFEST.md](./FINAL_GITHUB_RELEASE_MANIFEST.md) to `origin/main`.
2. **Decide on Section 4 History Rewrite:** Confirm *Leave historical `origin/main` diffs intact* **or** authorize executing the isolated `git-filter-repo` + `--force-with-lease` sanitization plan.
3. **Production Cutover & Management Approval:** Sign off on [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md) and configure production TLS/Supabase/backup settings before launch.
