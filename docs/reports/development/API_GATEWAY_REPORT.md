# Step 2 — Express API Gateway Report — The Grandora Hotel

**Date:** 2026-12-12  
**Scope:** Express API Gateway route parity, `/api/*` 404/405 handling, `Authorization` & server-side `INTERNAL_API_KEY` injection, `HttpOnly` cookie/CSRF forwarding, trusted-proxy rate limiting, zero-buffering SSE streaming/cancellation, `502`/`504` gateway error handling, integration testing, and live endpoint verification.

---

## 1. Complete API Route Inventory

| Endpoint | Method(s) | Frontend Caller(s) | Express Gateway (`server.ts`) | FastAPI Endpoint (`app/api/`) | Auth / Security Controls | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Monitoring / Probe | Proxies & aggregates backend liveness (`200` / `503`) | `health.py:get_health` | Public minimal status (providers redacted) | **PASS** |
| `/api/ready` | `GET` | Docker / Readiness | Proxies FastAPI `/api/ready` (`200` / `503`) | `health.py:get_readiness` | Public DB + vector store readiness | **PASS** |
| `/api/health/knowledge` | `GET` | Admin diagnostics | Proxies with `Authorization` & `X-API-Key` | `health.py:get_knowledge_diagnostics` | `verify_api_key` + `require_admin` (`401`/`403`) | **PASS** |
| `/api/hotel-info` | `GET` | `AuthRouting.test.tsx`, UI/SSR | Proxies FastAPI with static `HOTEL_KNOWLEDGE_BASE` fallback | `hotel_info.py:get_hotel_info` | Public read-only hotel data | **PASS** |
| `/api/chat` | `POST` | `AiAssistantDrawer.tsx` | Validates prompt, forwards `Cookie`/`Set-Cookie` + rate-limit headers | `chat.py:chat_endpoint` | `verify_api_key`, optional JWT or `HttpOnly` cookie, CSRF origin check, `rate_limit_chat` | **PASS** |
| `/api/chat/stream` | `POST` | `AiAssistantDrawer.tsx` | SSE zero-buffering stream, `flushHeaders()`, disconnect abort, partial-safe | `chat.py:chat_stream_endpoint` | `verify_api_key`, optional JWT or `HttpOnly` cookie, CSRF origin check, `rate_limit_chat` | **PASS** |
| `/api/chat/sessions` | `GET` | Step 3 UI (ready) | Proxies with `Authorization` & `X-API-Key` | `chat.py:list_my_chat_sessions` | `verify_api_key` + `get_current_user` (`401`) | **PASS** |
| `/api/chat/history/:sessionId` | `GET`, `DELETE` | `AiAssistantDrawer.tsx` | Forwards `Cookie` & `Set-Cookie`, CSRF check on `DELETE`, preserves `204`/`403`/`410` | `chat.py:get_history`, `clear_history` | `verify_api_key`, owner JWT or `anon_token_hash`, deletion tombstones | **PASS** |
| `/api/feedback` | `POST` | `AiAssistantDrawer.tsx` | Proxies JSON body & rate-limit headers | `feedback.py:submit_feedback` | `verify_api_key`, optional JWT, `rate_limit_feedback` | **PASS** |
| `/api/feedback` | `GET` | Admin tooling | Proxies with **full query params** (`?limit=...`), `Authorization`, `X-API-Key` | `feedback.py:list_feedback` | `verify_api_key` + `require_admin` | **PASS** |
| `/api/feedback/summary` | `GET` | Admin metrics | **Added in Step 2:** proxies with `Authorization` & `X-API-Key` | `feedback.py:feedback_summary` | `verify_api_key` + `require_admin` | **PASS** |
| `/api/inquiries` | `POST` | `ContactSection.tsx` | Validates required fields (`400`), forwards `Authorization` & `X-API-Key` | `inquiries.py:submit_inquiry` | `verify_api_key`, optional JWT, `claimToken` on anon, `rate_limit_inquiry` | **PASS** |
| `/api/inquiries` | `GET` | `AdminDashboard.tsx` | Proxies multi/string query params & `X-Total-Count` header | `inquiries.py:list_inquiries` | `verify_api_key` + `require_admin` | **PASS** |
| `/api/inquiries/stats` | `GET` | `AdminDashboard.tsx` | Proxies with `Authorization` & `X-API-Key` | `inquiries.py:inquiry_stats` | `verify_api_key` + `require_admin` | **PASS** |
| `/api/inquiries/my` | `GET` | `GuestDashboard.tsx` | Proxies with `Authorization` & `X-API-Key` | `inquiries.py:list_my_inquiries` | `verify_api_key` + `get_current_user` (`401`) | **PASS** |
| `/api/inquiries/claim` | `POST` | Guest claiming flow | Proxies `{ referenceId, claimToken }` with `Authorization` & `X-API-Key` | `inquiries.py:claim_inquiry` | `verify_api_key` + verified email + atomic single-use claim token | **PASS** |
| `/api/inquiries/:referenceId` | `GET`, `PATCH`, `DELETE` | `AdminDashboard.tsx` | Proxies with `Authorization` & `X-API-Key` | `inquiries.py:get/update/delete` | `verify_api_key`, guest owner (`GET`) / `require_admin` (`PATCH`, `DELETE`) | **PASS** |
| Unknown `/api/*` & wrong methods | `*` | Invalid callers | Returns JSON **`404`** (unknown path) or JSON **`405`** (`Allow` header); never SPA HTML | N/A | Gateway enforcement | **PASS** |
| Frontend SPA routes (`/`, `/login`, `/guest/dashboard`, `/admin`, etc.) | `GET` | React Router | Served via Vite (dev) or `dist/index.html` (prod) | N/A | Frontend routing preserved | **PASS** |

---

## 2. Modified and Created Files

### Modified Files
- [frontend/server.ts](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/server.ts) — Refactored into clean testable factory exports (`createGatewayApp`, `createServerApp`), added `GET /api/feedback/summary`, preserved multi-value query parameters (`GET /api/feedback`, `GET /api/inquiries`), added `/api/*` JSON `404`/`405` and JSON payload error middleware (`400`/`413`/`500`), separated upstream timeouts (`504`) from connection failures (`502`), reinforced cookie/CSRF origin checking (`verifyCookieCsrfOrigin`), and hardened SSE `flushHeaders()` + disconnect abort handling + partial-stream error signaling.
- [frontend/src/test/setup.ts](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/test/setup.ts) — Guarded browser `Element` and `window` jsdom stubs cleanly so `@vitest-environment node` gateway integration tests run without modifying browser test behavior.

### Created Files
- [frontend/src/test/Gateway.test.ts](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/test/Gateway.test.ts) — Automated Express API Gateway integration test suite (`8` test suites covering all `18` Task 9 requirements).
- [API_GATEWAY_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/API_GATEWAY_REPORT.md) — This report.

---

## 3. Summary of Requirements Verification

| Requirement | Verification Result | Classification |
| :--- | :--- | :--- |
| Complete missing `GET /api/feedback/summary` & `GET /api/feedback` query params | Verified in `Gateway.test.ts` and live `:3000` unauthenticated rejection (`401`) | **PASS** |
| Unknown `/api/*` returns JSON `404` / `405`, never SPA `index.html` | Verified in `Gateway.test.ts` and live `:3000` (`404` JSON, `405` + `Allow`, `/guest/dashboard` -> `200` HTML) | **PASS** |
| Server-side `INTERNAL_API_KEY` injection; browser `X-API-Key` discarded | Verified in `Gateway.test.ts` (with key injected and missing-key stripped -> `403`) | **PASS** |
| `Cookie` & multi-`Set-Cookie` attribute forwarding (`HttpOnly`, `SameSite`, `Secure`, `Path`, `Max-Age`) + CSRF origin check | Verified in `Gateway.test.ts` (`getSetCookie()` array length 2, attributes intact, cross-site `Origin` blocked `403`, `DELETE` `Max-Age=0` forwarded) and live `:3000` (`200`/`403`/`204`/`410`) | **PASS** |
| Trusted proxy `X-Forwarded-For` sanitization & rate-limit header forwarding | Verified in `Gateway.test.ts` (`trustProxy: false` overrides spoofed `8.8.8.8` with `127.0.0.1`; `429`, `Retry-After`, `X-RateLimit-*` forwarded) | **PASS** |
| Zero-buffering SSE streaming, `flushHeaders()`, disconnect cancellation, no fallback append on partial stream | Verified in `Gateway.test.ts` (real TCP mock upstream sees disconnect abort) and live `:3000` (`POST /api/chat/stream` SSE) | **PASS** |
| Gateway error handling (`502` connection refused vs `504` upstream timeout, zero stack/secret leaks) | Verified in `Gateway.test.ts` (`502` on closed port without internal port leak; `504` on slow upstream) | **PASS** |
| Operation with `REQUIRE_API_KEY=true` + shared `INTERNAL_API_KEY` | Verified in `backend/tests/test_security_hardening.py` + `Gateway.test.ts`; live `.env` currently has `REQUIRE_API_KEY=false` until operator key rotation | **MANUAL ACTION REQUIRED** (config activation in `.env`) |
| Live Supabase JWT sign-in end-to-end verification | Mocked JWT/Admin tests passed (`90/90` backend); live hosted Supabase login flows depend on configured guest/admin credentials | **PARTIAL** (mocked/synthetic tests verified; live Supabase tokens not invoked here) |

---

## 4. Test Counts & Verification Results

### Counts Summary
- **Backend (`pytest`):** Previous `90` -> Current **`90` passed, `0` failed** (`54.64s`).
- **Frontend (`vitest`):** Previous `19` -> Current **`27` passed, `0` failed** across **`3` test files** (`+8` gateway integration test suites covering all `18` Task 9 items).
- **TypeScript (`tsc --noEmit`):** **`0` errors**.
- **Production Build (`vite build && tsc -p tsconfig.server.json`):** **Passed** (`dist/` + `dist-server/` built cleanly).
- **Python Bytecode (`compileall`):** **`0` errors**.
- **Database State:** Schema **v6**, integrity **`ok`**, foreign-key violations **`0`**, existing records preserved.

### Verification Boundary Note
- `Gateway.test.ts` binds real local HTTP servers (`node:http` ephemeral ports + native `fetch` + Express `createGatewayApp`) against controlled mock upstream HTTP servers to deterministically exercise connection refusal (`502`), upstream timeouts (`504`), multi-value `Set-Cookie`, CSRF cross-site headers, `trustProxy`, and socket disconnect SSE cancellation.
- Live Express-to-FastAPI verification was additionally executed against the live running processes on **`http://127.0.0.1:8000`** and **`http://localhost:3000`**:
  - `/api/ready`: `200` direct & proxy (`"schema_version": 6`, `"indexed_chunks": 45`).
  - `/api/health` & `/api/hotel-info`: `200` direct & proxy (`status: "healthy"`).
  - `/api/unknown/gateway-probe`: `404` JSON; `POST /api/hotel-info`: `405` JSON (`Allow: GET`); `/guest/dashboard`: `200` HTML.
  - Unauthenticated & forged-Bearer checks across `/api/health/knowledge`, `/api/feedback/summary`, `/api/feedback?limit=5`, `/api/inquiries/my`, `/api/inquiries`, `/api/inquiries/stats`, `/api/chat/sessions`: all rejected **`401`**.
  - Live `POST /api/chat`, `GET /api/chat/history/{sid}` (`200` with `grandora_chat_secret` cookie vs `403` without cookie), `POST /api/chat/stream` (SSE), `DELETE /api/chat/history/{sid}` (`204`), and deleted-session tombstone `POST /api/chat` (`410`) all verified end-to-end (temporary verification session deleted cleanly afterward).

---

## 5. Remaining Blockers & Manual Actions

1. **Production Environment Activation (`MANUAL ACTION REQUIRED`):** Rotate `SECRET_KEY` and `API_KEY` (`backend/.env`) + set matching `INTERNAL_API_KEY` (`frontend/.env`) with `REQUIRE_API_KEY=true` before staging/production deployment, and set `TRUST_PROXY=true` in `frontend/.env` only when running behind a reverse proxy.
2. **Live Hosted Supabase Token Verification (`PARTIAL`):** Backend ES256 JWKS verification and Auth Admin email checks are verified with synthetic keys/mocks; run a live browser sign-in smoke check with real Supabase guest/admin accounts in deployment.
3. **Frontend Step 3 Work (Intentionally Deferred):** Multi-session sidebar/conversation-switcher UI in `AiAssistantDrawer.tsx` (consuming `GET /api/chat/sessions`) and frontend language checkbox fixes are outside Step 2 scope.

---

## 6. Step 2 Completion Status

**Status: Completed (`PASS`)** — All Express API Gateway proxy routes, `/api/*` JSON 404/405 guards, security headers, cookie/CSRF/API-key forwarding, SSE cancellation & timeout handling (`502`/`504`), integration tests (`27/27` frontend, `90/90` backend), production build, and live local verification checks are complete.
