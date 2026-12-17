# Step 1D — Python Dependency Vulnerability Remediation Report — The Grandora Hotel

**Date:** 2026-12-17  
**Phase:** Step 1D — Python Dependency Vulnerability Remediation  
**Base Git Commit:** `c3e2b61b339472ff2a1ab6aa017e2be123b04e48` (`main`)  
**Status:** **Completed (`backend/requirements.txt`: 0 Known Vulnerabilities; 197 / 197 Automated Tests Passed)**

---

## 1. Executive Summary

- Resolved all **`11` vulnerable packages (`180` advisories)** previously inside The Grandora Hotel `backend/requirements.txt` dependency closure.
- Executed compatible upgrades across `9` Python packages (`pyjwt`, `pypdf`, `cryptography`, `anyio`, `certifi`, `pillow`, `pyasn1`, `urllib3`, `filelock`), tightened minimum patched version floors in `backend/requirements.txt`, and separated unused neural embedding dependencies (`sentence-transformers`) into optional `backend/requirements-ml.txt`.
- Verified `python -m pip_audit -r backend/requirements.txt --progress-spinner off` reports **`No known vulnerabilities found`** (`0` vulnerabilities across the entire Grandora backend closure), alongside `npm --prefix frontend audit` reporting **`0` vulnerabilities**.
- Verified `python -m pip check` passes cleanly (`No broken requirements found.`), `pypdf 7.4.0` extracts all `10` pages of `The_Grandora_Hotel_Knowledge_Base.pdf`, `FastLocalEmbedding` (`384` dims, `45` chunks) and SQLite schema `v7` remain intact, live local servers (`:8000` & `:3000`) return HTTP `200`, and all **`197 / 197`** backend and frontend tests pass.

---

## 2. Modified & Added Dependency Files

| File | Action | Purpose |
| :--- | :--- | :--- |
| `backend/requirements.txt` | Modified | Upgraded direct minimums (`pyjwt[crypto]>=2.15.1`, `pypdf>=6.21.4`), added security minimum floors for transitive runtime dependencies (`anyio>=4.14.2`, `certifi>=2026.10.18`, `cryptography>=50.0.0`, `pillow>=12.3.0`, `pyasn1>=0.6.5`, `urllib3>=2.8.0`), and moved unused `sentence-transformers` to optional ML requirements. |
| `backend/requirements-ml.txt` | Created | Optional dependency manifest (`-r requirements.txt`, `sentence-transformers>=3.0.0`, `torch>=2.13.0`, `filelock>=4.3.0`) for deployments enabling `SentenceTransformerEmbedding` manually; default/configured `FastLocalEmbedding` works without it. |

---

## 3. Package Remediation Breakdown

### A. Upgraded & Patched Packages (Now `0` Advisories Each)

| Package | Type | Previous Version | Upgraded Version | Minimum Floor Set | Pre-Remediation Advisories | Post-Remediation Advisories |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pyjwt` (`pyjwt[crypto]`) | Direct | `2.13.0` | **`2.15.1`** | `>=2.15.1` | `15` | **`0`** |
| `pypdf` | Direct | `6.14.2` | **`7.4.0`** | `>=6.21.4` | `34` | **`0`** |
| `cryptography` | Transitive (`pyjwt`, `google-auth`) | `48.0.0` | **`51.0.1`** | `>=50.0.0` | `7` | **`0`** |
| `anyio` | Transitive (`starlette`, `httpx`, `openai`, `google-genai`) | `4.13.0` | **`4.16.0`** | `>=4.14.2` | `2` | **`0`** |
| `certifi` | Transitive (`httpx`, `httpcore`, `requests`) | `2026.5.20` | **`2026.11.20`** | `>=2026.10.18` | `2` | **`0`** |
| `pillow` | Transitive (`reportlab`) | `12.2.0` | **`13.0.0`** | `>=12.3.0` | `67` | **`0`** |
| `pyasn1` | Transitive (`pyasn1-modules`) | `0.6.3` | **`0.6.5`** | `>=0.6.5` | `10` | **`0`** |
| `urllib3` | Transitive (`requests`) | `2.7.0` | **`2.8.1`** | `>=2.8.0` | `3` | **`0`** |
| `filelock` | Local Env (formerly `sentence-transformers` closure) | `3.29.4` | **`4.6.1`** | `>=4.3.0` (`requirements-ml.txt`) | `36` | **`0`** |

*(Also upgraded transitive dependency `typing_extensions` `4.15.0` -> `4.16.0` as required by `anyio 4.16.0`.)*

### B. Optional ML Stack Isolation (`sentence-transformers`)

- **Runtime Finding:** Grandora's active configuration (`backend/.env` `EMBEDDING_PROVIDER=fast`) and vector store (`backend/vector_store/store_info.json`) use `FastLocalEmbedding` (`384` dimensions, `45` chunks), and `backend/app/rag/embeddings.py` handles missing `sentence_transformers` inside `get_embedding_model()` by falling back to `FastLocalEmbedding`.
- **Conflict Discovery:** In the host Python 3.14 environment, unrelated package `torchvision==0.27.0` strictly pins `torch==2.12.0`, and `torch==2.12.0` strictly pins `setuptools<82`. Upgrading `torch` or `setuptools` in the shared global user site-packages would violate those external pins (`pip check` failure), whereas isolating `sentence-transformers` into `backend/requirements-ml.txt` keeps Grandora's `backend/requirements.txt` closure clean (`56` packages, `0` vulnerabilities) and avoids shipping heavy ML/PyTorch packages in backend CI and Docker builds unless explicitly needed.

### C. Remaining Shared Global Environment Advisories (Outside Grandora Scope)

When running `python -m pip_audit` across all `196` packages in the shared global Python 3.14 user environment (`not` `-r backend/requirements.txt`), **`15` external packages (`53` advisories)** remain outside The Grandora Hotel backend closure:
- `torch==2.12.0` (`1`) and `setuptools==81.0.0` (`3`) — constrained by external `torchvision==0.27.0` in the global user environment.
- `13` unrelated global packages not referenced by `backend/requirements.txt`: `aiohttp`, `dnspython`, `ecdsa`, `langgraph-sdk`, `langsmith`, `multidict`, `orjson`, `pip`, `pymongo`, `python-engineio`, `python-jose`, `python-socketio`, `werkzeug`.
- **Recommendation:** Deploy/run production and CI inside isolated virtual environments or the existing `backend/Dockerfile` (`pip install -r backend/requirements.txt`), which now resolve **zero vulnerable packages**.

---

## 4. Verification Results

| Check | Command / Target | Verified Result |
| :--- | :--- | :--- |
| Requirements CVE scan | `python -m pip_audit -r backend/requirements.txt --progress-spinner off` | **Passed (`No known vulnerabilities found`)** |
| Global env CVE check (backend closure filter) | `python -m pip_audit --format json` | **0** advisories in Grandora `backend/requirements.txt` closure (`15` external-only packages remain in shared user env) |
| Frontend npm CVE audit | `npm --prefix frontend audit --json` | **Passed (`0` vulnerabilities across all severities)** |
| Python dependency consistency | `python -m pip check` | **Passed (`No broken requirements found.`)** |
| Python bytecode compilation | `python -m compileall -q backend/app backend/scripts` | **Passed** (exit code `0`) |
| Backend unit & integration tests | `python -m pytest backend/tests/ -v` | **121 / 121 passed** (`7` warnings, `23.13s`) |
| Frontend TypeScript check | `npm --prefix frontend run lint` (`tsc --noEmit`) | **0 errors** |
| Frontend Vitest suite | `npm --prefix frontend test` | **76 / 76 passed** across `12` test files (`16.50s`) |
| Frontend & Express production build | `npm --prefix frontend run build` | **Passed** (`vite build` in `1.19s` + `tsc -p tsconfig.server.json`) |
| **Combined Automated Tests** | Backend + Frontend | **197 / 197 passed** |
| `pypdf 7.4.0` PDF extraction | `extract_pdf_metadata` & `extract_text_from_pdf` on `The_Grandora_Hotel_Knowledge_Base.pdf` | **10 / 10 pages** extracted cleanly |
| Embeddings & Vector Store | `get_embedding_model()` & `backend/vector_store/store_info.json` | `FastLocalEmbedding` (`384` dims), `45` chunks preserved |
| SQLite Database Integrity | `backend/data/grandora.db` | `PRAGMA integrity_check` = `ok`, `0` FK violations, schema `v7`, `1` inquiry preserved |
| Live Local Servers | `http://127.0.0.1:8000/api/ready`, `http://localhost:3000/api/health`, `http://localhost:3000/api/hotel-info` | All returned **HTTP `200`** (`vector_store_loaded: true`, `indexed_chunks: 45`) |

---

## 5. Updated Readiness Metrics

| Metric | Before Step 1D | After Step 1D | Notes |
| :--- | :--- | :--- | :--- |
| **Security Readiness** | `92.86%` (`13.0 / 14`) | **`96.43%` (`13.5 / 14`)** | `+0.5` awarded after resolving all `11` vulnerable packages in `backend/requirements.txt` (`0` backend/frontend dependency advisories remaining). Final `0.5` remains production HTTPS/TLS deployment configuration. |
| **Overall Project Completion** | `89.18%` | **`89.54%`** | Reflects completed dependency vulnerability remediation across backend requirements with `197 / 197` passing tests. |
