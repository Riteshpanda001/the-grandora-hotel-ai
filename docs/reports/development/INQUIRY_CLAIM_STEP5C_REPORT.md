# Step 5C — Secure Inquiry Tracking & Claim System Report

**Project:** The Grandora Hotel (`thegrandorahotel.com`)
**Scope:** Step 5C — Secure Inquiry Tracking and Claim System (`INQUIRY_CLAIM_STEP5C_REPORT.md`)
**Overall Status:** **PARTIAL** (All automated backend/frontend implementation, build, TypeScript checks, 158 automated tests, and SQLite integrity checks passed using mocked Supabase/browser environments; live end-to-end verification with real Supabase email verification and live running ports `:3000 -> :8000` requires manual execution)

---

## 1. Modified & Created Files

| File | Action | Purpose |
| :--- | :--- | :--- |
| `backend/app/core/config.py` | Modified | Added `INQUIRY_CLAIM_TOKEN_TTL_HOURS: int = 24` to enforce bounded server-side claim token lifetimes without altering SQLite schema version 6. |
| `backend/app/db/inquiry_repo.py` | Modified | Enforced claim token TTL inside `InquiryRepository.link_owner_if_unowned()` using `received_at` UTC timestamps and cleared expired `claim_token_hash` values lazily inside write locks. |
| `frontend/src/lib/pendingClaim.ts` | Modified | Added 24-hour TTL pruning (`PENDING_CLAIM_TTL_MS`), `getPendingInquirySummaries()` (non-secret metadata `{ referenceId, createdAt }` for UI rendering), and on-demand `getPendingClaimToken()` lookup. |
| `frontend/src/context/AuthContext.tsx` | Modified | Cleared pending `sessionStorage` claim tokens cleanly during `signOut()` so unconsumed tokens never linger for a subsequent user on the same browser. |
| `frontend/src/components/GuestDashboard.tsx` | Modified | Added the **Claim Previous Inquiry** workflow integrating `POST /api/inquiries/claim` with explicit confirmation (`Claim Inquiry` → `Confirm Claim`), `claimInFlightRef` duplicate lock, error/loading/success alerts, automatic KPI & history refresh (`fetchMyInquiries`), token consumption cleanup, and immediate clearing on account switch (`userA -> userB`). |
| `backend/tests/test_inquiry_claim_step5c.py` | Created | Added 2 isolated-DB backend regression tests covering anonymous claim token issuance, ownership transfer, single-use replay rejection, unverified/invalid/mismatched-email 403s, 24h TTL expiration + hash scrubbing, cross-account lookup 401/403, and 6-thread concurrent claim atomicity. |
| `frontend/src/test/InquiryClaimStep5C.test.tsx` | Created | Added 3 Vitest/RTL regression tests covering 24h `sessionStorage` pruning, zero `localStorage`/DOM secret leakage, explicit two-step confirmation, double-click deduplication, KPI/history refresh after claim, HTTP 403 error display, and account-switch clearing. |

---

## 2. Implemented Features & Security Verification

1. **Secure Claim Workflow (`GuestDashboard.tsx` ↔ Express Gateway ↔ FastAPI `POST /api/inquiries/claim`):**
   - Renders eligible pending inquiries created anonymously in the current browser session inside a dedicated **Claim Previous Inquiry** card showing only `{ referenceId, createdAt }`.
   - Never mounts silently auto-claiming effects; requires an explicit click on **Claim Inquiry** followed by explicit confirmation (**Confirm Claim**) displaying the target account email.
   - Sends `POST /api/inquiries/claim` with verified `Authorization: Bearer <access_token>` and `{ referenceId, claimToken }`; removes consumed tokens from `sessionStorage` immediately upon HTTP `200` and refreshes overview metrics (`Total Inquiries`, `Pending Confirmation`, etc.), Recent Inquiries, and inquiry history.
   - Allows guests to **Dismiss** unwanted pending claims manually.

2. **Defense-in-Depth Claim Security:**
   - **Never authorizes by email or reference ID alone:** Backend `link_owner_if_unowned()` requires ALL of: verified Supabase JWT (`get_current_user`), trusted email verification (`resolve_verified_email_status()`), matching normalized email, constant-time SHA-256 `hmac.compare_digest` hash match, `user_id IS NULL`, and unexpired timestamp within `INQUIRY_CLAIM_TOKEN_TTL_HOURS` (`24` hours).
   - **Atomic Single-Use SQLite Update:** Uses `UPDATE inquiries SET user_id = ?, claim_token_hash = NULL ... WHERE reference_id = ? AND user_id IS NULL AND claim_token_hash = ? AND LOWER(email) = ?` inside `DatabaseManager.connection(write=True)`, ensuring at most one concurrent caller can win.
   - **Token Minimization & XSS/State Isolation:** Raw claim tokens are never written to URLs, `localStorage`, `console.*` logs, JSX, or React list state (`PendingInquirySummary` omits `claimToken`). Tokens auto-prune after 24 hours in `sessionStorage`, clear on `signOut()`, and clear on authenticated account switch (`userA -> userB`).
   - **No Inquiry/Account Enumeration:** Missing references, invalid tokens, expired tokens, mismatched emails, and unverified accounts all return uniform HTTP `403` responses on both `POST /api/inquiries/claim` and guest `GET /api/inquiries/{reference_id}`.

---

## 3. Automated Test & Build Results (Mocked Supabase / Isolated DBs)

| Check | Command | Previous Baseline | Current Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| Backend Python Compile | `python -m compileall -q backend/app backend/scripts` | Exit 0 | Exit 0 | **PASS** |
| Backend Pytest Suite | `python -m pytest backend/tests/ -v` | 99 passed | **101 passed, 0 failed** (6 PyJWT/Starlette warnings) | **PASS** |
| Frontend TypeScript Check | `npm --prefix frontend run lint` (`tsc --noEmit`) | 0 errors | **0 errors** | **PASS** |
| Frontend Vitest Suite | `npm --prefix frontend test` | 54 passed | **57 passed (8 files)** | **PASS** |
| Frontend Production Build | `npm --prefix frontend run build` | Passed | Passed in **1.55s** | **PASS** |
| Combined Automated Tests | Backend + Frontend | 153 passed | **158 passed, 0 failed** | **PASS** |

*Note on Test Scope:* `test_inquiry_claim_step5c.py` uses isolated temporary SQLite databases and mocked ES256 JWKS keys; frontend tests mock `@supabase/supabase-js` and `fetch`. Live Supabase email verification and real network round-trips require manual verification.

---

## 4. Database Integrity Verification

Verified against live `backend/data/grandora.db` after running all tests:
- `PRAGMA integrity_check`: `ok`
- `PRAGMA foreign_key_check`: `0` violations
- `schema_migrations` max version: `6` (unchanged)
- Preserved `inquiries` row count: `1`

---

## 5. Requirement Classification Summary

| Requirement | Status | Notes |
| :--- | :--- | :--- |
| Task 1 — Claim Previous Inquiry UI & `POST /api/inquiries/claim` integration | **PASS** | Explicit confirmation, loading/success/error states, duplicate lock, post-claim dashboard refresh, and token consumption cleanup verified. |
| Task 2 — Claim Token Security (TTL, atomicity, isolation, zero exposure) | **PASS** | Enforced 24h TTL on backend & `sessionStorage`, atomic single-use update, logout/account-switch wipe, uniform 403s. *(XSS risk note: storing short-lived anonymous tokens in `sessionStorage` assumes no third-party script injection on the origin; raw tokens are kept out of DOM/URLs/logs/localStorage to minimize exposure.)* |
| Task 3 — Regression Tests (claim, expired, invalid, duplicate, concurrent, unverified, switching) | **PASS** | Added 2 backend tests + 3 frontend tests; all 158 automated tests pass. |
| Task 4 — Complete Build, TypeScript, Pytest & Live Distinction | **PASS** | All checks run after final edits; mocked vs live boundaries documented clearly. |
| Live Supabase E2E Verification (`:3000 -> :8000` with verified email) | **MANUAL ACTION REQUIRED** | Requires live backend port `8000` running alongside `:3000` and a verified real Supabase test guest account. |

---

## 6. Remaining Blockers / Manual Steps

1. Start FastAPI locally on port `8000` alongside Express (`http://localhost:3000`):
   ```powershell
   cd backend
   python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. Test live anonymous inquiry submission on `/#contact` (while logged out), sign in via a **verified** Supabase guest account matching the inquiry email, confirm claim linking inside `/dashboard` → **Claim Previous Inquiry**, and confirm both SQLite persistence (`GET /api/inquiries/my`) and `sessionStorage` token removal in browser DevTools.
