# Step 5 — Guest Authentication, Dashboard & Inquiry Claim Completion Report

**Project:** The Grandora Hotel (`thegrandorahotel.com`)
**Scope:** Consolidated Completion Report for Steps 5A, 5B, 5C, and 5D (`GUEST_DASHBOARD_COMPLETION_REPORT.md`)
**Overall Status:** **PARTIAL** (All automated backend/frontend features, TypeScript checks, production build, 158 automated tests, SQLite schema v6 integrity checks, and isolated FastAPI HTTP boundary checks passed; live hosted Supabase round-trip verification and interactive Chrome DevTools verification on `:3000 -> :8000` remain manual actions)

---

## 1. Consolidated Modified & Created Files (Steps 5A–5D)

| File | Step | Action | Purpose |
| :--- | :--- | :--- | :--- |
| `frontend/src/types/auth.ts` | 5A | Modified | Extended `AuthContextType` with optional `authLinkError`, `clearAuthLinkError`, and `resendVerification`. |
| `frontend/src/lib/redirect.ts` | 5A | Modified | Added `parseAuthUrlParams`, `formatAuthLinkError`, `validateGuestPassword`, `SUPABASE_MIN_PASSWORD_LENGTH` (`6`), and `SUPABASE_MAX_PASSWORD_LENGTH` (`72`). |
| `frontend/src/context/AuthContext.tsx` | 5A, 5C, 5D | Modified | Added callback URL error parsing, `verifyOtp`, `exchangeCodeForSession`, URL token scrubbing, `resendVerification`, `/reset-password` recovery target, proactive expiry refresh + `visibilitychange` cleanup, resilient `signOut` clearing `pendingClaim`, and automatic `lastSignedInUserIdRef` account-switch / cross-tab `SIGNED_OUT` claim cleanup. |
| `frontend/src/components/GuestAuthModal.tsx` | 5A | Modified | Added duplicate submission locks (`submittingRef`), `isMountedRef` guards, timer cleanup (`portalTimerRef` & resend cooldown), password/visibility clearing on close/switch/logout, Verification Resend, Change Password from Guest Portal, `app_metadata.role` redirects, `noValidate` + accessible alert regions, and invalid/expired link recovery prompt. |
| `frontend/src/components/AdminLoginPage.tsx` | 5A | Modified | Added `submittingRef` double-submit lock, keyboard-accessible password visibility toggle, explicit label `htmlFor`/`id`, and credential clearing on sign-out or guest denial. |
| `frontend/src/App.tsx` | 5A | Modified | Added `AuthCallbackRoute` and `/auth/callback`, `/auth/confirm`, `/reset-password` routes plus role-aware post-login defaults (`/admin` vs `/dashboard`) in `GuestAuthRoute`. |
| `frontend/src/types/hotel.ts` | 5B | Modified | Added `GuestInquiryRecord` matching backend `_sanitize_guest_view` fields. |
| `frontend/src/components/GuestDashboard.tsx` | 5A, 5B, 5C | Modified | Added personalized welcome header & quick actions, real DB-backed KPI overview (`Total`, `Pending Confirmation`, `Contacted`, `Confirmed`, `Archived`), Recent Inquiries strip, status/search filtering, `GET /api/inquiries/{referenceId}` detail modal, validated `fullName`/`phone` profile editing with read-only User ID/Email/Role, Account Security + Change Password, and explicit two-step **Claim Previous Inquiry** (`POST /api/inquiries/claim`) workflow. |
| `backend/app/core/config.py` | 5C | Modified | Added `INQUIRY_CLAIM_TOKEN_TTL_HOURS: int = 24`. |
| `backend/app/db/inquiry_repo.py` | 5C | Modified | Enforced 24-hour claim token TTL using `received_at` UTC parsing inside `link_owner_if_unowned()` and scrubbed expired hashes atomically. |
| `frontend/src/lib/pendingClaim.ts` | 5C | Modified | Added 24-hour `PENDING_CLAIM_TTL_MS` pruning, non-secret `getPendingInquirySummaries()`, and on-demand `getPendingClaimToken()`. |
| `frontend/src/test/GuestAuthStep5A.test.tsx` | 5A | Created | 10 Vitest/RTL tests covering Step 5A auth flows, password clearing, callbacks, recovery link errors, and expiry timers. |
| `frontend/src/test/GuestDashboardStep5B.test.tsx` | 5B | Created | 3 Vitest/RTL tests covering overview stats, status/search filtering, single inquiry detail lookup, empty/retry states, profile validation, and read-only identity locks. |
| `backend/tests/test_inquiry_claim_step5c.py` | 5C | Created | 2 isolated-SQLite backend tests covering verified claiming, replay rejection, unverified/invalid/expired/mismatched `403`s, unauthorized lookup `401`/`403`s, and 6-thread concurrency. |
| `frontend/src/test/InquiryClaimStep5C.test.tsx` | 5C | Created | 3 Vitest/RTL tests verifying 24h `sessionStorage` pruning, zero secret exposure, explicit claim confirmation, double-click lock, KPI refresh, HTTP `403` handling, and account-switch cleanup. |

---

## 2. Implemented Features & Security Controls

- **Authentication Lifecycle (`GuestAuthModal.tsx`, `AuthContext.tsx`, `App.tsx`, `ProtectedRoute.tsx`):**
  - Guest sign-up (public guest scope only), sign-in with unconfirmed-email handling, resilient sign-out, email verification resend with cooldown, forgot-password request, `/auth/callback`, `/auth/confirm`, `/reset-password`, logged-in password changes, session restoration, proactive expiry refresh, and invalid/expired recovery link alerts.
  - Authoritative role checks read strictly from `app_metadata.role` (never `user_metadata`); `AdminProtectedRoute` enforces admin role isolation (`guests` redirected to `/dashboard?error=admin_access_required`).
- **Guest Dashboard & Profile Management (`GuestDashboard.tsx`):**
  - Displays real KPI counts (`Total Inquiries`, `Pending Confirmation`, `Contacted`, `Confirmed Inquiries`, and `Archived`) computed directly from `/api/inquiries/my` with zero fabricated metrics or confirmed room reservations.
  - Supports status filtering, keyword search, recent inquiries, and `GET /api/inquiries/{reference_id}` verification with `AbortController` cleanup and HTTP `401` session expiration handling.
  - Validates permitted profile updates (`fullName`, `phone`) consistently with `inquiryValidation.ts`, locks `Account User ID`, `Email Address`, and `Account Role` (`disabled` + `readOnly`), and keeps secure email change deferred (`OUT OF SCOPE` / Step 7).
- **Inquiry Claiming & Account Isolation (`pendingClaim.ts`, `inquiry_repo.py`, `GuestDashboard.tsx`, `AuthContext.tsx`):**
  - Anonymous inquiries receive single-use SHA-256-hashed `claimToken`s stored only in tab-scoped `sessionStorage` (`grandora_pending_inquiry_claims_v1`) with 24-hour TTL pruning on both client and backend.
  - Claims require explicit user confirmation (**Claim Inquiry** → **Confirm Claim**), verified Supabase JWT + verified email + normalized email match + constant-time `hmac.compare_digest` + atomic SQLite `user_id IS NULL` update.
  - Claims wipe automatically on `signOut()`, cross-tab `SIGNED_OUT`, and account switch (`userA -> userB`).
  - **SessionStorage Security Limitation:** Storing unauthenticated one-time claim tokens in browser `sessionStorage` carries residual exposure only if malicious third-party JavaScript achieves XSS on the origin; mitigated by React escaping, keeping tokens out of JSX/React list state/URLs/`localStorage`/logs, automatic 24-hour pruning, single-use server invalidation, and express security headers.

---

## 3. Final Verification Results

Ran after the final Step 5D edits:

| Check | Command | Result |
| :--- | :--- | :--- |
| Backend Python Compile | `python -m compileall -q backend/app backend/scripts` | **PASS** (Exit `0`) |
| Backend Full Test Suite | `python -m pytest backend/tests/ -v` | **PASS** (**101 passed, 0 failed**, 6 PyJWT/Starlette warnings) |
| Frontend TypeScript Check | `npm --prefix frontend run lint` (`tsc --noEmit`) | **PASS** (**0 errors**) |
| Frontend Full Test Suite | `npm --prefix frontend test` (`vitest run`) | **PASS** (**8 files passed, 57 passed, 0 failed**) |
| Frontend Production Build | `npm --prefix frontend run build` (`vite build && tsc -p tsconfig.server.json`) | **PASS** (Built in `1.79s`) |
| Combined Automated Tests | Backend + Frontend | **158 passed, 0 failed** |
| Live SQLite Integrity (`backend/data/grandora.db`) | `PRAGMA integrity_check` / `foreign_key_check` | **PASS** (`ok`, `0` FK violations, schema v6, `1` preserved inquiry) |
| Isolated FastAPI HTTP Probe (`127.0.0.1:8011`) | Health, unauth/forged `401` checks, valid `POST /api/inquiries` | **PASS** (`/api/health` `200`; `/my`, `/claim`, `/inquiries` -> `401`; valid POST -> `201` with `claimToken`) |

*Distinction of Verification Scope:* All 57 frontend tests mock `@supabase/supabase-js` and `fetch`; `test_inquiry_claim_step5c.py` and other backend auth/RBAC tests use isolated temporary SQLite databases and mocked ES256/HS256 JWT keys rather than live hosted Supabase Auth endpoints.

---

## 4. Requirement Classification Summary

| Area | Status | Notes |
| :--- | :--- | :--- |
| Step 5A — Guest Authentication UI & Callbacks | **PASS** | Sign-up, sign-in, logout, verification resend, forgot/reset/change password, expiry refresh, password clearing, duplicate guards, and RBAC redirects verified via mocked tests & TS build. |
| Step 5B — Guest Dashboard & Profile | **PASS** | Welcome header, real KPIs, filtering/search, single-reference detail inspection, read-only identity/role fields, and validated profile updates verified. |
| Step 5C — Secure Inquiry Tracking & Claiming | **PASS** | Explicit confirmation, 24h client & server TTL, atomic single-use SQLite update, replay/unverified/403 protections, logout & account-switch cleanup verified. |
| Admin Authorization & Private Cleanup | **PASS** | `AdminProtectedRoute` and backend `require_admin` tested; no secrets/tokens in logs, DOM, URLs, or `localStorage`. |
| Secure Email Address Change | **OUT OF SCOPE** | Deferred to Step 7 per instructions. |
| Live E2E (`:3000 -> :8000`) & Hosted Supabase Account Flow | **MANUAL ACTION REQUIRED** | Express (`:3000`, `<LOCAL_TASK_ID>`) is running, while unsandboxed FastAPI `:8000` startup requires user launch and Chrome DevTools remote debugging (`DevToolsActivePort`) was unavailable on host. |

---

## 5. Manual Testing Instructions for Remaining Live Verification

1. **Start Backend on Port 8000 Alongside Running Express (`http://localhost:3000`):**
   ```powershell
   cd backend
   python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. **Supabase Redirect Configuration:** Ensure `http://localhost:3000/auth/callback`, `http://localhost:3000/auth/confirm`, and `http://localhost:3000/reset-password` are allowed in Supabase Dashboard **Authentication → URL Configuration → Redirect URLs**.
3. **Interactive Verification in Chrome/Edge (`http://localhost:3000`):**
   - Submit an anonymous inquiry at `/#contact` while signed out.
   - Sign in with a verified hosted Supabase guest account matching that inquiry email (`/login` or Sign In modal).
   - Navigate to `/dashboard`, verify **Claim Previous Inquiry** displays the reference without exposing any token, click **Claim Inquiry** → **Confirm Claim**, and verify the KPI counter and **My Room Inquiries** update immediately while `sessionStorage` clears the claim entry.
   - Verify **Update Profile**, **Change Password**, **Reset Password** (`/reset-password`), guest denial from `/admin`, and **Sign Out** cleanup cleanly.
