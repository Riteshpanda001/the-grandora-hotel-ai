# Step 6C — Manual UAT Preparation & Execution Report

**Project:** The Grandora Hotel  
**Phase:** Step 6C — Accelerated Part 1, Part 2 & Part 3 Completion  
**Baseline Reference:** [FINAL_MANUAL_UAT_CHECKLIST.md](./FINAL_MANUAL_UAT_CHECKLIST.md) | [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md)  
**Verification State:** **Stage A (`UAT-G3`, `G4`, `G8`), Task 1C UX Fix, Task 1D-A Core Registration/Verification (`<UAT_GUEST_ACCOUNT_1>`), and Part 2/3 Accelerated Read-Only Admin, `TestClient` Guest RBAC (`9/9` HTTP `403`) + Live Unauth `10/10` (`401`), RAG (`97/97` eval), Targeted Suites (`38/38` pytest + `50/50` targeted Vitest across Tasks 1E & 2/3) Complete.** Live mutating checks (`UAT-G6` wrong-current-password, `UAT-G7` email change, `UAT-A5` redesigned Step 4B emails, `UAT-R4` live feedback, `UAT-R6` NVDA/VoiceOver) and production blockers remain honestly classified. Zero accounts altered, zero emails sent, DB/chunks intact.

---

## 1. Live Service & Route Verification

Both local runtime servers were started and probed read-only prior to manual UAT handoff:

| Service / Endpoint | Expected | Observed Status | Details |
| :--- | :--- | :--- | :--- |
| FastAPI Backend (`/api/ready`) | `200 OK`, DB & vector store ready | `200 OK` | `ready: true`, `database_connected: true`, `schema_version: 7`, `vector_store_loaded: true`, `indexed_chunks: 45` |
| Express Gateway (`/api/health`) | `200 OK`, backend proxy healthy | `200 OK` | `ok: true`, `fastapi_backend.status: "healthy"`, `total_documents: 1`, `total_chunks: 45` |

All `9` SPA routes required for guest authentication, protected dashboards, password recovery, email confirmation callbacks, and administrator entry returned `HTTP 200` with the mounted application root container (`root=True`):

| Route | HTTP Status | SPA Root Present | UAT Scope |
| :--- | :--- | :--- | :--- |
| `/` | `200` | Yes | Public hotel homepage & sign-in triggers |
| `/login` | `200` | Yes | `UAT-G3`, `UAT-G4`, `UAT-G5` |
| `/register` | `200` | Yes | `UAT-G1` |
| `/dashboard` | `200` | Yes | `UAT-G3`, `UAT-G4`, `UAT-G6`, `UAT-G7`, `UAT-G8` |
| `/guest/dashboard` | `200` | Yes | `UAT-G4` (protected redirect alias) |
| `/reset-password` | `200` | Yes | `UAT-G5` |
| `/auth/confirm` | `200` | Yes | `UAT-G2`, `UAT-G7` |
| `/auth/callback` | `200` | Yes | Auth callback redirect handling |
| `/admin/login` | `200` | Yes | `UAT-G4` (unauthenticated `/admin` redirect target) |

---

## 2. Operational Database & Vector Store Baseline

Read-only inspection of the operational SQLite database and knowledge index confirmed zero corruption and intact baseline records:

| Metric | Baseline Value |
| :--- | :--- |
| SQLite `PRAGMA integrity_check` | `ok` |
| SQLite `PRAGMA foreign_key_check` | `0` violations |
| Schema Version | `7` |
| Inquiries | `2` |
| Notification Dispatches | `4` |
| Audit Logs | `23` |
| Guest Feedback Records | `0` |
| Active Chat Sessions | `4` |
| Deleted Chat Session Tombstones | `7` |
| Vector Store Indexed Chunks | `45` (across `1` PDF knowledge source) |

---

## 3. Existing Supabase Accounts Inventory (Masked)

Read-only Supabase Admin inspection confirmed `3` registered user accounts (`0` credentials, tokens, or raw UUIDs displayed):

| Account Label | Masked Identifier | Role | Email Confirmed | Suitable for Read-Only Guest UAT? |
| :--- | :--- | :--- | :--- | :--- |
| `<ADMIN_ACCOUNT_1>` | `the***@gmail.com` | `admin` | `True` | No — reserve for Admin UAT & RBAC negative test only |
| `<VERIFIED_GUEST_ACCOUNT_1>` | `rit***@gmail.com` | `guest` | `True` | **Yes — recommended for first read-only login test (`UAT-G3`)** |
| `<VERIFIED_GUEST_ACCOUNT_2>` | `git***@gmail.com` | `guest` | `True` | Optional secondary verified guest account |

---

## 4. Test Classification: Read-Only vs. Account / Email Mutations (`UAT-G1`–`UAT-G8`)

To prevent premature mutations to live accounts or database rows, manual execution is divided into two strict stages as defined in [FINAL_MANUAL_UAT_CHECKLIST.md](./FINAL_MANUAL_UAT_CHECKLIST.md):

### Stage A — Session-Only / Read-Only Tests (Execute First)

These tests only inspect browser routing, session storage, login, refresh persistence, logout, and cross-tab synchronization using an **existing confirmed guest account**. They do not alter database inquiries, send SMTP emails, or mutate Supabase credentials.

| UAT ID | Title | Primary Route(s) | Status | Preconditions / Verified Notes |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-G3** | Guest Login & Refresh Persistence | `/dashboard` -> `/login?redirect=%2Fdashboard` -> `/dashboard` | **`PASS (Owner UI Verified)`** | Owner confirmed authenticated Guest Dashboard displayed, guest profile & inquiry stats preserved after refresh, email read-only, account ID protected. Unauthenticated `/dashboard` redirect URL checked independently via Chromium (`-> /login?redirect=%2Fdashboard`). |
| **UAT-G4** | Logout & Protected Direct URLs | `/dashboard`, `/guest/dashboard`, `/admin` | **`PASS (Owner UI + Redirect Check)`** | Owner confirmed signed-out `/dashboard` & `/guest/dashboard` displayed Guest Sign In and `/admin` displayed Admin Login. Independent Chromium verified exact `?redirect=` targets (`0` console/HTTP errors). |
| **UAT-G8** | Cross-Tab Session Sync & Logout | `/dashboard` across Tab A & Tab B | **`PASS (Owner UI Verified)`** | Owner confirmed both tabs showed authenticated Guest Dashboard, and after logout both tabs displayed Guest Sign In. Authenticated DevTools network/storage event trace remains UI-observed rather than DevTools-captured. |

### Stage B — Mutating / Real Email / Account Write Tests (Execute Only With Owner Approval)

These tests create accounts, send live Supabase SMTP confirmation or recovery emails, change credentials, or alter verified email state. **Do not modify `<VERIFIED_GUEST_ACCOUNT_1>` during Stage A.**

| UAT ID | Title | Mutation / External Side Effect | Status | Execution Notes |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-G1** | Registration & Anti-Enumeration | Creates disposable test user + triggers Supabase confirmation email | `PARTIAL PASS` | Live self-signup & email delivery passed (`2026-12-18` `<UAT_GUEST_ACCOUNT_1>`); pre-verification login rejection & live duplicate anti-enumeration check remain explicitly **`UNTESTED`** in live browser (covered by Vitest). |
| **UAT-G2** | Email Verification & Resend | Confirms disposable user + triggers resend confirmation email | `PARTIAL PASS` | Live confirmation link verified email (`email_confirmed_at: 2026-12-18T08:27:56.347624Z`) and opened Guest Dashboard (`Authenticated Guest`, `Email Verified`, `guest` role, `0` inquiries); `Resend Verification Email` live click remains explicitly **`UNTESTED`**. |
| **UAT-G5** | Forgot Password & Reset | Sends password reset email + changes password via `/reset-password` | **`PASS (Step 1C Live) / RE-VERIFY OPT.`** | Step 1C owner-verified live reset email, `/reset-password`, and fresh login; `GuestAuthStep5A` & `AuthRouting` verify recovery OTP, expired link banner, and post-logout state (`32/32` targeted tests passed). |
| **UAT-G6** | Change Password | Writes new password for authenticated account | **`PARTIAL PASS (Step 1C Happy Path; Live Reject Pending)`** | Both `GuestAuthModal` & `GuestDashboard` enforce `currentPassword` + complexity + mismatch + expired-session checks (`32/32` targeted Vitest passing). Live wrong-current-password rejection & `<UAT_GUEST_ACCOUNT_1>` fresh login pending consolidated manual check. |
| **UAT-G7** | Secure Email Change | Sends dual confirmation emails + updates account email | `PENDING UAT` | `#dashboard-email` read-only lock, `updateEmail` (`emailRedirectTo: /auth/confirm`), `new_email` pending banner, and same-email rejection verified in `GuestDashboardStep5B` (`32/32` targeted tests); live dual-link confirmation on `<UAT_GUEST_ACCOUNT_1>` pending consolidated check. |

---

## 5. Manual Execution Instructions: First Existing-Guest Login Test (`UAT-G3`)

Execute the steps below in a desktop Chromium/Chrome or Edge browser with DevTools (`Console` and `Network` tabs) open so any warning or HTTP error is immediately visible:

1. **Ensure a clean logged-out starting state:**
   - Open an incognito/private browser window (or clear existing `localhost:3000` site data).
2. **Verify protected redirect preservation (`/dashboard` -> `/login`):**
   - Navigate directly to `http://localhost:3000/dashboard`.
   - **Expected:** You are redirected immediately to `http://localhost:3000/login?redirect=%2Fdashboard` (never stuck on an empty dashboard or error boundary).
3. **Sign in as existing verified guest (`<VERIFIED_GUEST_ACCOUNT_1>`):**
   - Enter `<VERIFIED_GUEST_ACCOUNT_1>` (`rit***@gmail.com`) and your existing guest password.
   - Submit the Sign In form once (verify button disables while loading to prevent duplicate submission).
   - **Expected:** Redirect completes automatically back to `http://localhost:3000/dashboard`.
4. **Verify Guest Dashboard read-only state:**
   - Confirm the Welcome header displays the signed-in guest account identity.
   - Confirm `My Inquiries` renders existing inquiry records with human-readable room labels and dates (no raw database error, no raw token leakage).
   - Verify the **Profile & Security** section renders `#dashboard-email` as read-only for the signed-in account.
5. **Verify page-refresh persistence:**
   - Press `F5` (or browser reload) while on `http://localhost:3000/dashboard`.
   - **Expected:** The authenticated Guest Dashboard remains loaded without flashing or kicking you back to `/login`.
6. **Confirm clean browser telemetry:**
   - Check DevTools **Console** (expected: zero uncaught exceptions) and **Network** (expected: zero unexpected `4xx`/`5xx` errors on `/api/*` or Supabase `/auth/v1/*` requests).
7. **Proceed cleanly to `UAT-G4` and `UAT-G8` (still read-only):**
   - After confirming `UAT-G3`, duplicate `http://localhost:3000/dashboard` in Tab B (`UAT-G8`), click **Sign Out** in Tab A, confirm Tab B clears and redirects away from `/dashboard`, and finally probe `/dashboard`, `/guest/dashboard`, and `/admin` directly while signed out (`UAT-G4`).

---

## 6. Stage A Verification Results & Evidence Boundary (`UAT-G3`, `UAT-G4`, `UAT-G8`)

### 6.1 Owner-Provided UI / Screenshot Evidence

Owner-assisted live browser testing on `http://localhost:3000` (`2026-12-18`) established the following observed UI outcomes:

| UAT ID | Executed Date | Outcome | Owner-Observed UI / Screenshot Evidence |
| :--- | :--- | :--- | :--- |
| **`UAT-G3`** | `2026-12-18` | **`PASS (UI Verified)`** | Authenticated Guest Dashboard displayed; guest profile and inquiry statistics preserved after reported page refresh; email field displayed read-only and account ID protected/masked. |
| **`UAT-G4`** | `2026-12-18` | **`PASS (UI Verified)`** | Signed-out `/dashboard` displayed Guest Sign In; signed-out `/guest/dashboard` displayed Guest Sign In; signed-out `/admin` displayed Admin Login. |
| **`UAT-G8`** | `2026-12-18` | **`PASS (UI Verified)`** | Both browser tabs displayed the authenticated Guest Dashboard; following logout, both tabs displayed Guest Sign In. |
| `UAT-G1` | `2026-12-18` | `PARTIAL PASS` | Core self-registration & confirmation email delivery passed (`<UAT_GUEST_ACCOUNT_1>`); pre-verification login rejection & duplicate anti-enumeration live checks remain **`UNTESTED`** |
| `UAT-G2` | `2026-12-18` | `PARTIAL PASS` | Confirmation link verified account and entered Guest Dashboard (`Authenticated Guest`, `Email Verified`, `guest`, `0` inquiries); live Resend button remains **`UNTESTED`** |
| `UAT-G5` | `Step 1C` | **`PASS (Step 1C Live)`** | Owner-verified live recovery email, `/reset-password`, and fresh login; automated suites passing (`RE-VERIFY OPT.` on `<UAT_GUEST_ACCOUNT_1>`) |
| `UAT-G6` | `Step 1C` / `2026-12-18` | **`PARTIAL PASS`** | Step 1C happy path + `GuestAuthStep5A` wrong-current-password/complexity/expiry suite verified; live wrong-current-password test pending on `<UAT_GUEST_ACCOUNT_1>` |
| `UAT-G7` | — | **`PENDING UAT`** | Automated `GuestDashboardStep5B` & `/auth/confirm` verified; live dual-email confirmation pending on `<UAT_GUEST_ACCOUNT_1>` |

### 6.2 Distinction: Observed UI Results vs. Unverified Owner Session Telemetry & Server-Side Behavior

To preserve strict audit accuracy, owner screenshot/UI observations are separated from technical dimensions that require independent inspection:

| Dimension | Verified in Owner Session? | Independent Non-Destructive Check Result | Technical Boundary / Caveat |
| :--- | :--- | :--- | :--- |
| **Post-Login Redirect Query String (`?redirect=...`)** | Not shown in UI-only summary | **Verified signed-out redirects in headless Chromium** (Section `6.3`) | Signed-out redirect targets match `ProtectedRoute` / `AdminProtectedRoute` expectations; owner's authenticated browser address-bar `?redirect=` round-trip URLs were not separately screenshotted. |
| **DevTools Console & Network Trace During Authenticated Flow** | Not captured in owner evidence | **Verified `0` console/page/HTTP `4xx`–`5xx` errors on signed-out redirects** | Authenticated browser DevTools network/console logs during `UAT-G3` refresh and `UAT-G8` cross-tab `SIGNED_OUT` sync remain uncaptured live (covered by code inspection and automated Vitest suites). |
| **Server-Side Session Enforcement & Post-Logout JWT Lifetime** | Not directly testable from UI alone | **Verified unauthenticated API rejection (`HTTP 401`) on `10/10` Express gateway routes + `3/3` direct backend routes** (Section `6.4`) | `AuthContext.tsx` clears client tokens and calls `supabase.auth.signOut()`, which syncs across tabs via `onAuthStateChange` and prevents authenticated UI/API calls from reusing cleared browser state. FastAPI validates stateless Supabase ES256 JWTs on every protected endpoint; prior to natural JWT `exp`, FastAPI does not maintain an extra server-side JWT blocklist (standard stateless JWT behavior). |

### 6.3 Independent Headless Chromium Route Redirect Checks (`2026-12-18`)

Executed read-only against the running Express + Vite app (`http://127.0.0.1:3000`) with fresh unauthenticated contexts:

| Requested Route | Observed Final URL | Rendered Heading | Console / Page Errors | HTTP `4xx`/`5xx` Requests |
| :--- | :--- | :--- | :--- | :--- |
| `/dashboard` | `/login?redirect=%2Fdashboard` | `"Guest Sign In"` | `0` / `0` | `0` |
| `/guest/dashboard` | `/login?redirect=%2Fguest%2Fdashboard` | `"Guest Sign In"` | `0` / `0` | `0` |
| `/admin` | `/admin/login?redirect=%2Fadmin` | `"The Grandora Hotel"` | `0` / `0` | `0` |
| `/admin/dashboard` | `/admin/login?redirect=%2Fadmin%2Fdashboard` | `"The Grandora Hotel"` | `0` / `0` | `0` |

### 6.4 Non-Destructive Unauthenticated API & Internal Key Enforcement (`2026-12-18`)

Executed read-only after Stage A manual testing (`0` mutations, `0` inquiries or logs written):

- **Express Gateway (`http://127.0.0.1:3000`, server-side `X-API-Key` injected):** `10/10` protected guest and admin endpoints rejected unauthenticated requests with **`HTTP 401`** (`Authentication required. Please provide a valid Bearer token in the Authorization header.`):
  - `GET /api/inquiries/my`
  - `POST /api/inquiries/claim`
  - `GET /api/inquiries/<SYNTHETIC_REF_ID>`
  - `GET /api/inquiries`
  - `GET /api/inquiries/stats`
  - `GET /api/inquiries/analytics`
  - `GET /api/feedback`
  - `GET /api/feedback/summary`
  - `GET /api/health/knowledge`
  - `GET /api/audit/logs`
- **Direct FastAPI Backend (`http://127.0.0.1:8000`, without `X-API-Key`):** `3/3` sampled endpoints rejected requests with **`HTTP 401`**:
  - `GET /api/audit/logs` (`HTTP 401` — `Missing 'X-API-Key' authentication header.`)
  - `GET /api/inquiries/my` (`HTTP 401` — `Authentication required...`)
  - `GET /api/inquiries` (`HTTP 401` — `Authentication required...`)

### 6.5 Post-Stage-A Operational Integrity & Service Health Check (`2026-12-18`)

Re-verified after Stage A completion:
- **FastAPI `/api/ready` (`200 OK`):** `ready: true`, `database_connected: true`, `schema_version: 7`, `vector_store_loaded: true`, `indexed_chunks: 45`.
- **Express `/api/health` (`200 OK`):** `ok: true`, `fastapi_backend.status: "healthy"`, `total_documents: 1`, `total_chunks: 45`.
- **SQLite Operational Counts Unchanged:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `schema_version = 7`, `inquiries = 2`, `notification_dispatches = 4`, `audit_logs = 23`, `feedback = 0`, `active_sessions = 4`, `tombstones = 7`.
- **Supabase Accounts Unchanged:** `3` total (`1` admin, `2` confirmed guests).

---

## 7. Stage B Preparation — `UAT-G1` Guest Self-Registration (Task 1C)

> **Execution Guardrail:** No registration form was submitted, no test account was created, and no confirmation email was sent during Task 1C preparation. Execute Section `7.4` below only when ready for manual testing with one dedicated disposable test email.

### 7.1 `/register` Route DOM, Form Fields & Validation Verification

Read-only headless Chromium inspection of `http://127.0.0.1:3000/register` (`0` console errors, `0` page errors, `0` HTTP `4xx`/`5xx` responses) and source inspection of [GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx) and [redirect.ts](../../../frontend/src/lib/redirect.ts) confirmed:

- **Rendered Heading:** `"Guest Registration"`
- **Form Fields & Controls (`view === 'signup'`):**
  - `#signup-name` (`type="text"`, `required`): trimmed length must be `>= 2` characters (`"Please enter your full name (minimum 2 characters)."`).
  - `#signup-email` (`type="email"`, `required`): must satisfy email format (`^[^\s@]+@[^\s@]+\.[^\s@]+$`).
  - `#signup-password` (`type="password"`, `required`, `minlength="8"`, `maxlength="72"`): with `"Show password"` toggle (`aria-pressed`), non-empty / non-whitespace, `8–72` characters, containing at least `1` lowercase (`a-z`), `1` uppercase (`A-Z`), `1` digit (`0-9`), and `1` symbol (`[^A-Za-z0-9\s]`).
  - `#signup-confirm-password` (`type="password"`, `required`, `minlength="8"`, `maxlength="72"`): with `"Show password confirmation"` toggle, must exactly match `#signup-password`.
  - **Submit Button:** `"Create Guest Account"` — guarded by `submittingRef` + `disabled={submitting}` to block duplicate submissions; calls `clearSensitiveFields()` after completion/close.
- **Guest Scope Hardening:** `AuthContext.tsx` `signUp()` only attaches `full_name` and optional `phone` in `user_metadata` and never assigns `app_metadata.role = "admin"`.

### 7.2 Supabase Signup, Email Confirmation, SMTP & Redirect Configuration (Read-Only)

- **Environment Consistency:** `VITE_SUPABASE_URL` matches backend `SUPABASE_URL`, publishable key is present in `frontend/.env`, and `SUPABASE_SECRET_KEY` is present in `backend/.env` (values omitted).
- **Live Supabase `/auth/v1/settings`:** `disable_signup = false` (public registration enabled), `email_enabled = true`, `mailer_autoconfirm = false` (email confirmation mandatory before session activation). *(Dashboard password complexity policy & redirect URL allowlists are not exposed in public settings and rely on project auth dashboard config + frontend `validateGuestPassword` parity.)*
- **Email Confirmation Redirect:** `AuthContext.tsx` sends `emailRedirectTo = ${window.location.origin}/auth/callback` (`http://localhost:3000/auth/callback` locally), alongside `/auth/confirm` callback support in [App.tsx](../../../frontend/src/App.tsx).
- **SMTP Readiness:** Backend `EmailService.is_configured = True` (`smtp.gmail.com:587`, `SMTP_USE_TLS = True`); guest signup verification links are delivered by **Supabase Auth's configured custom SMTP provider**.
- **Pre-Test 3-Account Baseline:** Exactly `3` Supabase accounts exist prior to `UAT-G1`:
  1. `<ADMIN_ACCOUNT_1>` (`the***@gmail.com`, `admin`, `confirmed=True`)
  2. `<VERIFIED_GUEST_ACCOUNT_1>` (`rit***@gmail.com`, `guest`, `confirmed=True`)
  3. `<VERIFIED_GUEST_ACCOUNT_2>` (`git***@gmail.com`, `guest`, `confirmed=True`)

### 7.3 Expected Confirmation UI, Duplicate Handling & Unverified Account Restrictions

- **Successful New Signup (`verification-pending`):** When `mailer_autoconfirm = false`, `signUp()` returns `user` with `session = null`, clears passwords, and transitions to **"Verify Your Email Address"** showing: *"If `<email>` is eligible for registration, we have sent an authentication link to confirm your email and activate your guest portal. Already registered? Please sign in or use Forgot Password instead."* Includes **Resend Verification Email** (`60s` cooldown) and **Proceed to Sign In**.
- **Duplicate Email Anti-Enumeration:** Registering with an existing verified email triggers the exact same neutral **`verification-pending`** screen (handling both explicit `user already registered` / `already exists` messages and Supabase's empty `identities: []` response without revealing account existence).
- **Unverified Account Restrictions:**
  - No Supabase session token is granted upon initial signup (`data.session === null`).
  - Attempting sign-in prior to email verification fails (`email not confirmed`) and routes back to `verification-pending` with the resend button.
  - Protected routes (`/dashboard`, `/guest/dashboard`) deny unauthenticated access, `/admin` blocks non-admin roles, and `POST /api/inquiries/claim` explicitly enforces verified email via `resolve_verified_email_status()` (`HTTP 403` when unverified).

### 7.4 Owner-Assisted Registration Instructions (`UAT-G1`)

Use **one dedicated disposable/test email address** owned by you (`<DISPOSABLE_UAT_EMAIL>`, **never** the `3` baseline accounts for the new-signup step):

1. Open a clean incognito browser window on `http://localhost:3000/register` with DevTools (`Console` and `Network`) open.
2. **Negative Client Validation Check (optional before valid submit):** Enter a weak password (e.g. missing uppercase/symbol or mismatched confirmation) and verify inline validation blocks submission without calling Supabase `/auth/v1/signup`.
3. **New Guest Registration:**
   - Fill **Full Name** (`>= 2` chars), `<DISPOSABLE_UAT_EMAIL>`, a compliant **Password** (`8–72` chars, upper/lower/digit/symbol), and matching **Confirm Password**.
   - Click **Create Guest Account** once -> confirm loading spinner / disabled button prevents double submit, passwords clear, and UI transitions to **Verify Your Email Address** (`verification-pending`).
4. **Pre-Verification Sign-In Restriction Check:**
   - Before clicking the confirmation email link, click **Proceed to Sign In** and attempt to sign in with `<DISPOSABLE_UAT_EMAIL>` + password -> confirm sign-in is blocked and returns to **`verification-pending`**.
5. **Duplicate Anti-Enumeration Check:**
   - Return to `http://localhost:3000/register` and submit registration again using an already-registered email (`<VERIFIED_GUEST_ACCOUNT_1>` `rit***@gmail.com`) -> confirm the UI displays the **identical neutral `Verify Your Email Address` message** without revealing that the email already exists.
6. **Inspect Test Mailbox (Pause before `UAT-G2`):**
   - Confirm the verification email arrived at `<DISPOSABLE_UAT_EMAIL>` (record delivery time and whether clicking the link is deferred to `UAT-G2` or tested next).

### 7.5 Safe Test-Account Cleanup Rules

- Never alter, delete, change password, or run Change Email on `<ADMIN_ACCOUNT_1>`, `<VERIFIED_GUEST_ACCOUNT_1>`, or `<VERIFIED_GUEST_ACCOUNT_2>`.
- Record only masked `<DISPOSABLE_UAT_EMAIL>` outcomes in reports (never store passwords or raw unmasked emails in Git-tracked documentation).
- Do not submit production inquiries or feedback under the disposable account in SQLite (`inquiries` must stay at `2` operational records; `feedback` at `0`).
- Once `UAT-G1` (and any approved `UAT-G2` / `UAT-G7` follow-on checks using that same disposable user) finishes, delete the synthetic test user from Supabase Auth (`Users` admin cleanup) and verify Supabase returns to the **3-account baseline**.

---

## 8. Task 1C Investigation — Validation Enforcement, Synthetic Test Account & Stale Error UX (`2026-12-18`)

Following owner UAT observations (`123456` rejected for minimum length; subsequent registration with `<SYNTHETIC_EXAMPLE_UAT_USER>` displayed **"Verify Your Email Address"**; exact password in the second attempt unconfirmed), a non-destructive technical investigation was conducted across [GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx), [redirect.ts](../../../frontend/src/lib/redirect.ts), [AuthContext.tsx](../../../frontend/src/context/AuthContext.tsx), headless Chromium, live Supabase Admin read-only APIs, and SQLite.

### 8.1 Isolated Password & Mismatch Validation Verification (`0` Live Supabase Calls)

Executed in headless Chromium against `http://127.0.0.1:3000/register` with Playwright network interception aborting any `**/auth/v1/**` call (`supabaseCallsTriggered = 0` confirmed across every invalid case):

| Test Input Case | Password / Confirm Pair | Rendered Error (`[role="alert"]`) | View Stayed On | Supabase `/auth/v1/*` Calls |
| :--- | :--- | :--- | :--- | :---: |
| Too short | `123456` / `123456` | `"Password must be at least 8 characters long."` | `"Guest Registration"` | `0` |
| Digits only (`8` chars) | `12345678` / `12345678` | `"Password must include at least one lowercase letter (a-z)."` | `"Guest Registration"` | `0` |
| Lowercase only | `abcdefgh` / `abcdefgh` | `"Password must include at least one uppercase letter (A-Z)."` | `"Guest Registration"` | `0` |
| Uppercase only | `ABCDEFGH` / `ABCDEFGH` | `"Password must include at least one lowercase letter (a-z)."` | `"Guest Registration"` | `0` |
| Missing digit & symbol | `Abcdefgh` / `Abcdefgh` | `"Password must include at least one number (0-9)."` | `"Guest Registration"` | `0` |
| Missing symbol | `Abcdefg1` / `Abcdefg1` | `"Password must include at least one symbol (e.g. !@#$%^&*)."` | `"Guest Registration"` | `0` |
| Whitespace only | `"        "` / `"        "` | `"Please enter a valid password (cannot be only spaces)."` | `"Guest Registration"` | `0` |
| Password mismatch | `ValidPass1!` / `ValidPass2!` | `"Passwords do not match. Please ensure both passwords match."` | `"Guest Registration"` | `0` |

**Conclusion on Client Password Gate:** There is **no bypass defect** in `handleSignUp` (`GuestAuthModal.tsx`) or `validateGuestPassword` (`redirect.ts`). Inputs such as `12345678` are deterministically blocked before `AuthContext.tsx` `signUp()` is ever invoked.

### 8.2 Supabase Account Audit (`<SYNTHETIC_EXAMPLE_UAT_USER>`) & Operational DB Integrity

Read-only inspection of `GET /auth/v1/admin/users` and SQLite after the owner's manual test established:

- **Total Supabase Accounts:** **`4`** (up from the `3`-account pre-test baseline).
- **Synthetic Account Created:** `<SYNTHETIC_EXAMPLE_UAT_USER>` (`example.com` placeholder domain) exists in Supabase Auth with `role = guest`, `confirmed = False` (`email_confirmed_at` unset), `created_at = 2026-12-18T07:34:17.780395Z` (`13:04:17 +05:30`), `last_sign_in_at = None`, `providers = ['email']`.
- **Root-Cause Inference for Second Submission:** Because `handleSignUp` strictly blocks invalid passwords with `0` Supabase network calls and the account was created cleanly at `07:34:17Z`, the second submission passed client-side `validateGuestPassword` (`8–72` chars, lowercase, uppercase, digit, symbol) and confirmation matching (exact plaintext password cannot be inspected server-side because Supabase hashes credentials).
- **Placeholder Domain Limitation:** Registration with an `@example.com` placeholder domain triggers Supabase user creation and renders **"Verify Your Email Address"**, but `@example.com` cannot receive a real verification email for `UAT-G2` confirmation testing.
- **Existing Baseline Account & DB Integrity Preserved:** All `3` original accounts (`the***@gmail.com` admin `confirmed=True`, `rit***@gmail.com` guest `confirmed=True`, `git***@gmail.com` guest `confirmed=True`) and SQLite (`PRAGMA integrity_check = ok`, `0` FK violations, `2` inquiries, `23` audits) remain completely intact.

### 8.3 Confirmed Gaps & Root Causes (Source Left Unmodified Pending Review)

1. **Confirmed UX Gap — Stale `[role="alert"]` Error Banner During Subsequent Input Edits:**
   - **Evidence:** In isolated Chromium testing, after `123456` triggered `"Password must be at least 8 characters long."` and the tester typed `12345678` into `#signup-password`, the old `"at least 8 characters"` alert remained visible on screen prior to resubmission. Similarly, editing `#signup-confirm-password` to match `#signup-password` left `"Passwords do not match. Please ensure both passwords match."` rendered until the form was submitted again.
   - **Root Cause:** Input `onChange` handlers in [GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx) update `fullName`, `email`, `password`, and `confirmPassword` without clearing `errorMessage` (so stale alerts persist across edits until `handleSignUp` resets `errorMessage` at submission time).
   - **Recommended Fix:** Clear `errorMessage` (when present) inside the input `onChange` handlers on active form fields in `GuestAuthModal.tsx`, and consider adding non-intrusive live password requirement checklist feedback for `#signup-password`.
2. **Server-Side Supabase Password Policy Verification Item (`GET /auth/v1/settings`):**
   - **Evidence:** Live public `GET /auth/v1/settings` returned `"password_min_length": null` and `"password_required_characters": null`.
   - **Root Cause / Risk:** Public `/auth/v1/settings` does not confirm project-dashboard server enforcement (`null` fields), so direct HTTP callers bypassing React UI could create weaker passwords if Supabase Dashboard -> **Authentication -> Sign In / Up** does not have server-side `Minimum password length >= 8` and `Lowercase, uppercase letters, digits and symbols` enabled.
   - **Recommended Action:** Owner verification in Supabase Dashboard that server-side password length (`8`) and character-class enforcement are active alongside `validateGuestPassword`.
3. **Synthetic Account Cleanup Pending Approval:**
   - Keep `<SYNTHETIC_EXAMPLE_UAT_USER>` untouched during review; upon owner authorization, delete that single synthetic user via Supabase Admin/Dashboard to restore the clean `3`-account baseline before re-running `UAT-G1` / `UAT-G2` using one real deliverable disposable test email.

---

## 9. Task 1C-A — Stale Validation Error UX Fix & Post-Fix Verification (`2026-12-18`)

### 9.1 Implemented Correction

Updated [GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx) and added automated regression coverage in [GuestAuthStep5A.test.tsx](../../../frontend/src/test/GuestAuthStep5A.test.tsx):

- **Field-Scoped Error Tracking (`ValidationErrorScope`):**
  - Client-side validation errors (`setValidationError(message, scope)`) tag the originating field scope (`'fullName'`, `'email'`, `'currentPassword'`, `'password'`, `'passwordPair'`).
  - Editing the targeted input calls `clearValidationOnEdit(...)`, clearing the stale alert immediately once the tester edits that field (for `'passwordPair'` mismatch errors, editing either password or confirmation clears the mismatch alert cleanly; unrelated field edits do not dismiss an active error on another field).
- **Preservation of Meaningful Server & Auth Errors (`setServerError`):**
  - Authentication/backend errors returned from Supabase (`Invalid login credentials`, signup service failures, resend/recovery errors, wrong current password, or expired session/link notices) set `validationErrorScope = null`, preserving them cleanly across input edits until the next explicit form submission, view switch, or dialog close.
- **Preserved Guardrails:** All `validateGuestPassword` complexity rules (`8–72` chars, lowercase, uppercase, number, symbol, non-whitespace), duplicate-submission `submittingRef` locks, and `clearSensitiveFields()` cleanup remain unchanged.

### 9.2 Verification Results

- **Isolated Invalid-Password Chromium Suite (`8/8` cases, `0` Supabase requests):** Repeated `too_short_123456`, `digits_only_12345678`, `lowercase_only`, `uppercase_only`, `no_digit_no_symbol`, `no_symbol_Abcdefg1`, `whitespace_only`, and `password_mismatch` against live `http://127.0.0.1:3000/register` with Playwright aborting all `**/auth/v1/**` calls. Every invalid input stayed on `"Guest Registration"`, triggered **`0`** Supabase requests, and cleared stale alerts immediately upon editing `#signup-password` (`staleAfterTypingNewPassword: []`, `alertsStillVisible: []`).
- **Frontend Verification (`npm --prefix frontend`):**
  - `tsc --noEmit` (`npm --prefix frontend run lint`): **`0` TypeScript errors**.
  - `vitest run --maxWorkers=2` (`npm --prefix frontend test -- --maxWorkers=2`): **`13/13` test files, `80/80` tests passed** (including the new Task 1C-A stale-error & server-error preservation test in `GuestAuthStep5A.test.tsx`).
  - Production Build (`npm --prefix frontend run build`): **Passed** (`vite build && tsc -p tsconfig.server.json`).
- **Live Services, Supabase & Database Preservation:**
  - FastAPI `/api/ready`: **`200 OK`** (`schema_version: 7`, `indexed_chunks: 45`).
  - Express `/api/health`: **`200 OK`** (`fastapi_backend.status: "healthy"`).
  - SQLite & Supabase unchanged (`PRAGMA integrity_check = ok`, `0` FK violations, `2` inquiries, `23` audit logs; `4` Supabase users — cleanup of `<SYNTHETIC_EXAMPLE_UAT_USER>` remains deferred pending owner approval).

---

## 10. Task 1C-D — Final Registration Correction Verification (`2026-12-18`)

### 10.1 Consolidated Task 1C-A / 1C-B / 1C-C / 1C-D Verification Summary

| Sub-Task | Scope | Verified Outcome |
| :--- | :--- | :--- |
| **Task 1C-A** | Stale Validation Error UX Correction ([GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx), [GuestAuthStep5A.test.tsx](../../../frontend/src/test/GuestAuthStep5A.test.tsx)) | Field-scoped `ValidationErrorScope` clears stale alerts on relevant input edit while preserving Supabase server errors; `0` TS errors, `80/80` Vitest, production build passed, `8/8` isolated invalid-password Chromium checks blocked with `0` Supabase calls. |
| **Task 1C-B (Owner Verified)** | Supabase Server Password & Security Settings | Owner screenshots confirmed server-side minimum password length `8`, uppercase/lowercase/digits/symbols requirements, secure email change, secure password change, and current-password enforcement enabled. Leaked-password protection remains disabled due to Supabase Free plan limitation. |
| **Task 1C-C (Owner Verified)** | Synthetic Test Account Cleanup | Owner deleted `<SYNTHETIC_EXAMPLE_UAT_USER>` through the Supabase Dashboard. |
| **Task 1C-D (Read-Only Check)** | Clean Baseline, Database & Health Re-Verification | Verified clean `3`-account baseline restored (`<SYNTHETIC_EXAMPLE_UAT_USER>` absent), intact SQLite baseline, healthy live APIs, and `45` indexed vector chunks. |

### 10.2 Post-Cleanup Read-Only Verification (`2026-12-18`)

- **Supabase Accounts (`GET /auth/v1/admin/users`):** **`3` original accounts remain**; `<SYNTHETIC_EXAMPLE_UAT_USER>` is **confirmed absent**:
  1. `<ADMIN_ACCOUNT_1>` (`the***@gmail.com`, `role=admin`, `confirmed=True`)
  2. `<VERIFIED_GUEST_ACCOUNT_1>` (`rit***@gmail.com`, `role=guest`, `confirmed=True`)
  3. `<VERIFIED_GUEST_ACCOUNT_2>` (`git***@gmail.com`, `role=guest`, `confirmed=True`)
- **SQLite Operational Integrity (`PRAGMA` & Table Counts):**
  - `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations, `schema_version = 7`
  - `inquiries = 2`, `notification_dispatches = 4`, `audit_logs = 23`, `feedback = 0`, `active_sessions = 4`, `tombstones = 7`
- **Live Services & Vector Store:**
  - FastAPI `/api/ready`: **`200 OK`** (`ready: true`, `database_connected: true`, `schema_version: 7`, `vector_store_loaded: true`, `indexed_chunks: 45`)
  - Express `/api/health`: **`200 OK`** (`ok: true`, `fastapi_backend.status: "healthy"`, `total_documents: 1`, `total_chunks: 45`)
- **Next Gate:** `UAT-G1` and `UAT-G2` remain **`PENDING UAT`** until live self-registration and confirmation-link verification are executed end-to-end using one real deliverable disposable test email.

---

## 11. Task 1D-A — Live Registration and Email Verification Audit (`2026-12-18`)

### 11.1 Owner-Verified Live Flows vs. Explicitly Untested Sub-Cases

Owner-assisted live UAT executed `/register` using a dedicated deliverable test mailbox (`<UAT_GUEST_ACCOUNT_1>`). Scope boundaries are separated explicitly below:

| UAT ID | Verified Passing Live Actions | Explicitly Untested Live Sub-Cases |
| :--- | :--- | :--- |
| **`UAT-G1`** *(Registration)* | Dedicated test guest submitted `/register`; hotel confirmation email was received cleanly in the test inbox. | **Untested live:** Pre-verification sign-in rejection (`email not confirmed` barrier) and live duplicate-email anti-enumeration check *(automated coverage via Vitest)*. |
| **`UAT-G2`** *(Email Verification)* | Clicked confirmation link -> verified email -> entered Guest Dashboard showing **`Authenticated Guest`** and **`Email Verified`** badges, `guest` role, and **`0` inquiries**. | **Untested live:** **`Resend Verification Email`** button click & cooldown flow *(automated coverage via Vitest `GuestAuthStep5A`)*. |

### 11.2 Read-Only Supabase `4`-Account Audit (`GET /auth/v1/admin/users`)

Inspection after live confirmation established **`4` Supabase accounts** (`3` original accounts untouched + `1` newly confirmed test guest preserved for upcoming password & email-change UAT):

| Account Label | Masked Identifier | Role | Confirmed | `created_at` (UTC) | `email_confirmed_at` (UTC) | `last_sign_in_at` (UTC) | Status |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| `<UAT_GUEST_ACCOUNT_1>` *(New Test Guest)* | `rit***@gmail.com` | `guest` | `True` | `2026-12-18T08:25:48.027359Z` | `2026-12-18T08:27:56.347624Z` | `2026-12-18T08:27:56.361669Z` | **Preserved for `UAT-G5`/`G6`/`G7`** |
| `<ADMIN_ACCOUNT_1>` *(Original)* | `the***@gmail.com` | `admin` | `True` | `2026-12-16T19:18:33.749026Z` | `2026-12-16T19:18:33.78083Z` | `2026-12-17T14:23:30.688007Z` | Unchanged |
| `<VERIFIED_GUEST_ACCOUNT_1>` *(Original)* | `rit***@gmail.com` | `guest` | `True` | `2026-12-16T19:06:43.409993Z` | `2026-12-16T19:07:09.419045Z` | `2026-12-18T07:12:35.530735Z` | Unchanged |
| `<VERIFIED_GUEST_ACCOUNT_2>` *(Original)* | `git***@gmail.com` | `guest` | `True` | `2026-12-16T18:55:02.516162Z` | `2026-12-16T18:56:42.039925Z` | `2026-12-16T18:56:42.048081Z` | Unchanged |

### 11.3 Post-Verification Database, Vector Store & Service Health Baseline

- **SQLite Operational Integrity (`backend/data/grandora.db`):**
  - `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations, `schema_version = 7`
  - `inquiries = 2`, `notification_dispatches = 4`, `audit_logs = 23`, `feedback = 0`, `active_sessions = 4`, `tombstones = 7`
- **Live Services & Knowledge Store:**
  - FastAPI `/api/ready`: **`200 OK`** (`ready: true`, `database_connected: true`, `schema_version: 7`, `vector_store_loaded: true`, `indexed_chunks: 45`)
  - Express `/api/health`: **`200 OK`** (`ok: true`, `fastapi_backend.status: "healthy"`, `total_documents: 1`, `total_chunks: 45`)
  - Vector Store ([store_info.json](../../../backend/vector_store/store_info.json)): **`45`** chunks (`FastLocalEmbedding`, `384` dimensions).
- **Retention Notice:** `<UAT_GUEST_ACCOUNT_1>` is intentionally preserved for upcoming Password Reset (`UAT-G5`), Change Password (`UAT-G6`), and Secure Email Change (`UAT-G7`) manual tests before final UAT cleanup.

---

## 12. Task 1E — Accelerated Guest Authentication Completion (`2026-12-18`)

### 12.1 Combined Coverage Review & Targeted Vitest Verification (`UAT-G5`, `UAT-G6`, `UAT-G7`)

Code review of [GuestAuthModal.tsx](../../../frontend/src/components/auth/GuestAuthModal.tsx), [GuestDashboard.tsx](../../../frontend/src/components/guest/GuestDashboard.tsx), [AuthContext.tsx](../../../frontend/src/context/AuthContext.tsx), and [App.tsx](../../../frontend/src/App.tsx) alongside a targeted Vitest run (`npm --prefix frontend test -- src/test/GuestAuthStep5A.test.tsx src/test/GuestDashboardStep5B.test.tsx src/test/AuthRouting.test.tsx --maxWorkers=2`) confirmed **`3/3` files, `32/32` tests passed in `11.46s`** (without modifying source code):

| UAT ID | Automated & Code Coverage Verified (`32/32` Vitest) | Reused Prior Live Evidence | Remaining Essential Live Checks | Honest Classification |
| :--- | :--- | :--- | :--- | :--- |
| **`UAT-G5`** *(Forgot Password & Reset)* | Forgot-password dispatch, `/auth/confirm` & `/reset-password` recovery flow without current password, expired recovery link notice, post-logout cleanup | **Step 1C:** Owner verified recovery email receipt, reset link update, and fresh login | Optional spot re-check on `<UAT_GUEST_ACCOUNT_1>` only | **`PASS (Step 1C Live) / RE-VERIFY OPT.`** |
| **`UAT-G6`** *(Change Password)* | Both Portal & `GuestDashboard` enforce `requireCurrentPassword: true`, `8–72` complexity, mismatch rejection, wrong current password error handling, expired-session detection (`expireSession()`), double-submit guard, and field clearing | **Step 1C:** Authenticated password update + fresh login verified | Test wrong `Current Password` error + valid update + fresh login on `<UAT_GUEST_ACCOUNT_1>` | **`PARTIAL PASS`** |
| **`UAT-G7`** *(Secure Email Change)* | `#dashboard-email` locked read-only, same-email validation block, `updateUser({ email }, { emailRedirectTo: '/auth/confirm' })`, `new_email` pending status banner, email stays unchanged until confirmation | None live yet | Submit Change Email on `<UAT_GUEST_ACCOUNT_1>` -> complete dual confirmation via `/auth/confirm` | **`PENDING UAT`** |
| *(Blocked Platform Feature)* | Leaked-password (HIBP) check | Owner confirmed in Task 1C-B | Requires paid Supabase plan | **`BLOCKED (Free Plan)`** |

### 12.2 Short Consolidated Manual Checklist (`<UAT_GUEST_ACCOUNT_1>` Only)

Use **only** the dedicated UAT guest `<UAT_GUEST_ACCOUNT_1>` (`rit***@gmail.com`, `created_at: 2026-12-18T08:25:48Z`). Do **not** alter the `3` original accounts (`<ADMIN_ACCOUNT_1>`, `<VERIFIED_GUEST_ACCOUNT_1>`, `<VERIFIED_GUEST_ACCOUNT_2>`):

1. **`UAT-G6` — Change Password (Wrong + Correct Current Password):**
   - Sign in on `http://localhost:3000/dashboard` as `<UAT_GUEST_ACCOUNT_1>`.
   - In **Account Security & Change Password**, submit an **incorrect** Current Password with a valid New Password (`8+` chars, upper/lower/digit/symbol) -> confirm error rejection without clearing your session.
   - Re-submit with the **correct** Current Password + new compliant password -> confirm success message, **Sign Out**, and sign back in with the new password.
2. **`UAT-G5` — Optional Forgot Password Re-Check:**
   - *(Optional since Step 1C passed)* Click **Forgot password?** on `/login` for `<UAT_GUEST_ACCOUNT_1>`, open the reset link (`/reset-password`), set a new password without Current Password, and log in cleanly.
3. **`UAT-G7` — Secure Email Change:**
   - On `/dashboard`, confirm `#dashboard-email` is read-only.
   - Submit **Change Email Address** to a second disposable mailbox you control -> confirm the primary `#dashboard-email` stays unchanged while **`Pending confirmation for ...`** shows, then confirm the Supabase `email_change` link(s) via `/auth/confirm` and verify login works with the updated email.

### 12.3 Baseline Preservation Verified (`2026-12-18`)

- **Supabase Accounts (`4` preserved):** `1` original admin (`the***@gmail.com`), `2` original guests (`rit***@gmail.com`, `git***@gmail.com`), `1` confirmed `<UAT_GUEST_ACCOUNT_1>` (`email_confirmed_at: 2026-12-18T08:27:56.347624Z`).
- **SQLite Operational Baseline:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `schema_version = 7`, `inquiries = 2`, `notification_dispatches = 4`, `audit_logs = 23`, `feedback = 0`, `active_sessions = 4`, `tombstones = 7`.
- **Services & Vector Store:** FastAPI `/api/ready` **`200 OK`** (`indexed_chunks: 45`), Express `/api/health` **`200 OK`** (`fastapi_backend.status: "healthy"`), [store_info.json](../../../backend/vector_store/store_info.json) (`45` chunks, `384` dimensions).

---

## 13. Accelerated Part 2 & Part 3 — Admin Dashboard, RAG & Final UAT Consolidation (`2026-12-18`)

### 13.1 Admin Dashboard Modules, RBAC & Protected API Enforcement (`UAT-A1`–`UAT-A5`)

Read-only verification against FastAPI (`TestClient` over live operational `grandora.db` with zero SQLite writes) plus targeted automated suites (`test_admin_dashboard_step6a.py`, `test_feedback_analytics_step6b.py`, `test_knowledge_step6c.py`, `test_audit_health_step6d.py`, `test_auth_rbac.py`: **`38/38` pytest passed** including RAG suites; targeted Vitest Admin + AI Drawer suites: **`6/6` files, `18/18` tests passed**) established:

- **Guest/Admin RBAC & Unauthenticated Isolation:**
  - Unauthenticated Express gateway (`:3000`): **`10/10`** protected endpoints returned **`HTTP 401`** (verified Task 1B); direct `:8000` without `X-API-Key` rejected with **`HTTP 401`**.
  - Authenticated ordinary **guest** role (`role="guest"`): **`9/9`** Admin APIs returned **`HTTP 403`** (`GET /api/inquiries`, `/api/inquiries/stats`, `/api/inquiries/analytics`, `/api/feedback`, `/api/feedback/summary`, `/api/health/knowledge`, `/api/audit/logs`, `/api/audit/logs/export`, `POST /api/health/knowledge/test-retrieval`).
- **All 6 Admin Read-Only Modules Verified (`HTTP 200`, Real Operational Counts):**
  - **Inquiries & Stats (`UAT-A2`):** `GET /api/inquiries` (`X-Total-Count: 2`, `2` records), `GET /api/inquiries/stats` (`total: 2, pending: 0, confirmed: 0, contacted: 2, archived: 0`).
  - **Analytics (`UAT-A3`):** `GET /api/inquiries/analytics` (`200`, returning `dailyTrends`, `dateRange`, `inquiryTypeDistribution`, `roomDistribution`, `statusDistribution`, `totalInquiries`).
  - **AI Feedback (`UAT-A3`):** `GET /api/feedback` (`0` items), `GET /api/feedback/summary` (`total: 0, averageRating: 0.0, satisfactionPercentage: 0.0`).
  - **Knowledge Base & Read-Only Retrieval (`UAT-A3`):** `GET /api/health/knowledge` (`200 OK`); `POST /api/health/knowledge/test-retrieval` returned `3` chunks each for English (`"Luxury Suite rate"`), Hindi Devanagari (`"डीलक्स रूम किराया"`), and Odia (`"ଡିଲକ୍ସ ରୁମ ଭଡ଼ା"`).
  - **Audit Logs & Sanitized CSV Export (`UAT-A3`):** `GET /api/audit/logs` (`200 OK`, `total: 23`), `GET /api/audit/logs/export` (`200 OK`, `text/csv; charset=utf-8`).
  - **System Health (`UAT-A3`):** Live `/api/ready` (`200 OK`, `schema_version: 7`, `indexed_chunks: 45`) and Express `/api/health` (`200 OK`).
- **Evidence Distinction (`UAT-A1`–`A5`):**
  - `UAT-A1`, `UAT-A2`, `UAT-A3`: Reused prior owner-verified `/admin/login` (`app_metadata.role: admin`) & all `6` dashboard tabs post-HTTP-502 fix + today's read-only backend/RBAC + Vitest verification (**`PARTIAL PASS / POST-STEP 6B BROWSER RE-CHECK OPT.`**).
  - `UAT-A4` *(KB Reindex)*: Verified via automated `test_knowledge_step6c` & `AdminKnowledgeStep6C` (`409` lock + audit logging); not executed mutating on live vector store during Step 6C (**`PASS (Automated Only) / STAGING WINDOW ONLY`**).
  - `UAT-A5` *(Inquiry -> Claim -> Status + 3 Step 4B HTML Emails)*: Step 2D owner verified pre-Step 4B live email pipeline; redesigned Step 4B HTML inbox rendering remains **`PENDING UAT`** (controlled staging/owner email trigger required).

### 13.2 Multilingual RAG, History, Security & Accessibility Summary (`UAT-R1`–`UAT-R6`)

- **Deterministic Multilingual RAG Benchmark (`rag_eval_dataset.json`):** **`97/97` passed in `1.01s`** (`0` failures, `45` vector chunks), verifying English, Hindi Devanagari, Romanized Hindi, Odia script, Romanized Odia, mixed queries, Deluxe occupancy follow-ups (`p3_c4`), topic switches, unknown info blocking, and prompt-injection/secret-extraction blocks.
- **Targeted Tests & Reused Live / UI / Accessibility Evidence:**
  - Backend RAG suites (`test_rag_pipeline.py`, `test_rag_assistant_step3.py`) included in today's **`38/38`** passing pytest run; Frontend `AiAssistantDrawer.test.tsx` (`5/5`) included in today's **`18/18`** passing Vitest run.
  - Reused Step 6B Task 3B (`41/41` live HTTP/SSE checks), Task 4C live uncached Hindi (`3514.5ms`) & Odia (`2030.7ms`) Deluxe Room occupancy follow-ups, Task 3C (`20/20` live security probes), and Task 3A Playwright (`53/53` responsive checks across `320px–1920px`, focus traps, `Escape` key restore, `0` console/overflow errors).
  - Honest status distinction: `UAT-R1`–`R3` (**`PASS (Live Backend/SSE + 97-Eval + Automated UI); Browser Drawer Spot Check Opt.`**), `UAT-R4` (**`PASS (Automated Only) / LIVE FEEDBACK PENDING`**, `0` live feedback rows), `UAT-R5` (**`PASS (Automated 53/53) / DEVICE CHECK OPT.`**), `UAT-R6` (**`PARTIAL PASS (Task 3A Keyboard/Focus Traps Verified; NVDA/VoiceOver PENDING)`**).

### 13.3 Preserved Operational Baseline (Post-Check Verified)

- **Supabase (`4` accounts preserved):** `1` confirmed admin (`the***@gmail.com`), `2` original confirmed guests (`rit***@gmail.com`, `git***@gmail.com`), `1` confirmed `<UAT_GUEST_ACCOUNT_1>` (`rit***@gmail.com`).
- **SQLite Operational Counts Unchanged:** `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `schema_version = 7`, `inquiries = 2`, `notification_dispatches = 4`, `audit_logs = 23`, `feedback = 0`, `active_sessions = 4`, `tombstones = 7`.
- **Services & Vector Store:** FastAPI `/api/ready` (`200 OK`), Express `/api/health` (`200 OK`), [store_info.json](../../../backend/vector_store/store_info.json) (`45` chunks, `FastLocalEmbedding`, `384` dimensions).

### 13.4 Consolidated Remaining Live UAT & Production Blockers

- **Remaining Optional / Essential Live Manual UAT Before Final Cleanup:**
  1. **Guest Account Writes (`<UAT_GUEST_ACCOUNT_1>` only):** `UAT-G6` wrong-current-password rejection + fresh login; `UAT-G7` live dual-email change confirmation (`/auth/confirm`); optional `UAT-G1`/`G2` untested sub-cases (`unverified login block`, `duplicate email live`, `Resend` button) & optional `UAT-G5` reset re-check. Clean up `<UAT_GUEST_ACCOUNT_1>` afterward once approved.
  2. **Controlled Staging / Live Checks:** `UAT-A5` live inbox check of redesigned Step 4B HTML templates + `UAT-R4` single live feedback vote (using backup/cleanup plan), plus `UAT-R6` assistive screen-reader pass (`NVDA`/`VoiceOver`) and optional `UAT-A1`–`A3` post-Step-6B visual spot check.
- **Consolidated Production Release Blockers (Unchanged from Step 6B Task 5C + Latest Live DevTools Note):**
  1. **Docker Engine / Compose Testing (`BLOCKED` locally):** Docker CLI/Engine unavailable on this Windows host; must validate container build, networking isolation, and restart persistence on a Docker-enabled host/CI runner (note [render.yaml](../../../render.yaml) added for Render free-tier portfolio/staging deployment).
  2. **Live HTTPS Reverse Proxy & Production `.env` Cutover (`CRITICAL / PENDING`):** TLS termination (`TRUST_PROXY=true`, `proxy_buffering off;` on SSE, `DEBUG=false`, HTTPS `CORS_ORIGINS`, `Secure` cookies, production Supabase redirect allowlists).
  3. **Hotel Management Written Sign-Off & Legal Draft Removal (`CRITICAL / PENDING`):** [HOTEL_MANAGEMENT_APPROVAL.md](../../management/HOTEL_MANAGEMENT_APPROVAL.md) (`GST %`, Wi-Fi wording, `DRAFT` legal banners).
  4. **Free-Plan Auth Limitation & Key Rotation (`MEDIUM`):** Supabase leaked-password protection disabled on Free plan; unused/failing optional `GROK_API_KEY` should be removed or rotated prior to cutover; optional historical `git-filter-repo` privacy decision & scheduled off-host DB backup cron remain open.
  5. **Interactive Browser Re-Check (`BLOCKED` via DevTools MCP `DevToolsActivePort` missing):** Re-verify updated Hero/Dining/AI-Promo layout and live mandatory verified-guest inquiry flow interactively in Chrome/Chromium (`UAT-A5` updated checklist).
