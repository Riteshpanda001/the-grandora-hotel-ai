# Password Change Error Resolution Report — The Grandora Hotel

**Date:** 2026-12-17  
**Workspace:** `d:/PROJECTS/The Grandora Hotel`  
**Supabase SDK Verified:** `@supabase/supabase-js@2.119.2` (`@supabase/auth-js@2.119.2`)  
**Policy Notice:** Zero Supabase dashboard settings were relaxed, no Admin API bypasses were used, no passwords or tokens are logged, and zero live emails or Git commits/pushes were executed.

---

## 1. Confirmed Root Causes

1. **Missing `current_password` in Authenticated Password Change (`"Current password required when setting new password."`):**
   - Installed `@supabase/auth-js@2.119.2` defines `UserAttributes.current_password?: string` alongside `password?: string`. When Supabase's *"Secure password change"* policy is active on an authenticated session, GoTrue rejects `supabase.auth.updateUser({ password })` if `current_password` is omitted.
   - Previously:
     - `AuthContext.updatePassword` only accepted `newPassword: string` and called `supabase.auth.updateUser({ password: newPassword })` without `current_password`.
     - Both [GuestAuthModal.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/auth/GuestAuthModal.tsx) (`Change Password` mode) and [GuestDashboard.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/guest/GuestDashboard.tsx) (`Account Security -> Change Password`) rendered only *New Password* and *Confirm New Password* inputs.
     - *(Note: Neither `AdminDashboard.tsx` nor `AdminLoginPage.tsx` renders an inline Change Password form; authenticated admins changing passwords via `GuestAuthModal` / `/dashboard` inherit the same shared fix.)*

2. **Stale Reset Warning After Recovery (`"This password reset link is missing or has expired."`) & Premature Banner Clearing:**
   - In [App.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/App.tsx) (`AuthCallbackRoute` on `/reset-password`), `fallbackResetNotice` checked `mode === 'reset' && !authLinkError && !isRecoveryMode && (!session || !user)`, triggering the *"missing or has expired"* warning if the user completed password recovery and later signed out or cancelled while remaining on `/reset-password`.
   - In [GuestAuthModal.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/auth/GuestAuthModal.tsx), the view-sync `useEffect` previously included `user` and `isRecoveryMode` directly without an open-transition guard, causing `setIsRecoveryMode(false)` during recovery completion to immediately clear `successMessage` and override `'update-password'` before the user saw confirmation.

---

## 2. Modified Files

| File | Summary of Changes |
|---|---|
| [auth.ts](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/types/auth.ts) | Added `UpdatePasswordParams` (`newPassword`, optional `currentPassword`) and updated `AuthContextType.updatePassword` signature. |
| [redirect.ts](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/lib/redirect.ts) | Added shared `validatePasswordChangeInputs()`, `isPasswordUpdateSessionError()`, and `formatPasswordUpdateError()` enforcing missing current-password checks, `8–72` char complexity, same-password prevention, confirmation matching, and distinct incorrect-current-password vs expired-session/network errors. |
| [AuthContext.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/context/AuthContext.tsx) | Updated `updatePassword()` to send `{ current_password, password }` via `supabase.auth.updateUser()` in authenticated Change Password flows while keeping recovery/invite flows on `{ password }` only; cleaned residual `?code=` / `?token_hash=` / `#access_token=` URL params and notices on completion. |
| [GuestAuthModal.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/auth/GuestAuthModal.tsx) | Added `Current Password *` field (`id="update-current-password"`, independent visibility toggle) **only** when `isChangePasswordFlow` (`view === 'update-password' && user && !isRecoveryMode`), cleared all password fields/toggles on submit/close/view-switch/logout, separated open-initialization state (`wasOpenRef` / `prevInitialViewRef`) from recovery transitions, and cleared link notices on cancel. |
| [GuestDashboard.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/guest/GuestDashboard.tsx) | Added `Current Password` input (`id="dashboard-current-password"`) above `New Password` with its own show/hide toggle, shared validation, current-vs-new difference guard, expired-session handling, and full field/toggle clearing on success or account change. |
| [App.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/App.tsx) | Tracked `hadRecoverySession` inside `AuthCallbackRoute` so successful recovery completion, sign-out after recovery, or modal dismissal on `/reset-password` never resurfaces the stale `"This password reset link is missing or has expired."` warning. |
| [GuestAuthStep5A.test.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/test/GuestAuthStep5A.test.tsx) | Added regression tests covering missing/incorrect/same/weak/mismatch/valid current password in both Guest Portal and `GuestDashboard`, field visibility toggles, field clearing on close/success, expired-session error handling, and `/reset-password` recovery without old password + post-update/post-logout warning cleanup. |

---

## 3. Authentication & Security Verification

- **SDK API Compliance:** Verified `node_modules/@supabase/auth-js/dist/main/lib/types.d.ts` (`v2.119.2`) supports `UserAttributes.current_password` natively.
- **No Bypass / No Relaxation:** Current-password enforcement remains active on Supabase; client-side validation prevents empty submissions, weak passwords, confirmation mismatches, and reusing the identical current password; zero admin APIs or `service_role` credentials are touched.
- **Workflow Separation:**
  - **Authenticated Change Password** (`!isRecoveryMode`): requires & submits `current_password` + `password`.
  - **Password Recovery / Invite** (`isRecoveryMode === true`): omits *Current Password* input and submits `{ password }` cleanly.
- **Zero Credential Logging:** No passwords, access tokens, or refresh tokens are written to `console`, `localStorage`, or telemetry.

---

## 4. Automated Regression Results

All automated checks passed **after** the final edits (exceeding the previous `195`-test baseline with `2` new frontend regression specs):

| Check | Result | Notes |
|---|---|---|
| `npm --prefix frontend run lint` (`tsc --noEmit`) | **PASS (`0` errors)** | Verified TypeScript strict contracts across SPA & tests |
| `npm --prefix frontend test` (`vitest run`) | **PASS (`12/12` files, `76/76` tests in `15.00s`)** | Mocked `@supabase/supabase-js` & `fetch` for UI auth suites; `+2` new tests over `74` baseline |
| `npm --prefix frontend run build` (`vite build && tsc -p tsconfig.server.json`) | **PASS (`1.34s`)** | `2,146` Vite modules + Express gateway compiled cleanly |
| `python -m compileall -q backend/app backend/scripts` | **PASS** | Exit `0` |
| `python -m pytest backend/tests/ -v` | **PASS (`121/121` in `24.12s`)** | Mocked LLM/SMTP & ephemeral test JWTs (`6` expected test-fixture warnings) |
| **Combined Automated Tests** | **`197 / 197` PASSED** | `0` failed, `0` skipped |

---

## 5. Remaining Manual Live Verification Steps

Because Vitest mocks `@supabase/supabase-js`, verify the following once against your live running `http://localhost:3000` app (`frontend/.env` + hosted Supabase):

1. **Guest Portal Change Password:** Sign in as a test guest → open **Guest Portal** → click **Change Password**:
   - Confirm **Current Password** rejects wrong password cleanly with `"Your current password is incorrect. Please check and try again."`
   - Enter the valid current password + a compliant new password (`8+` chars, upper, lower, digit, symbol) → submit → confirm Supabase returns success and fields clear automatically.
   - Sign out and sign back in with the **new** password to confirm end-to-end persistence.
2. **Guest Dashboard Change Password:** Navigate to `/dashboard` → **Account Security → Change Password** → confirm **Current Password**, visibility toggles, and successful update.
3. **Recovery Separation Re-Check:** Trigger **Forgot Password**, open the recovery email link on `/reset-password`, confirm **Current Password** is **not** asked, set a new password, and confirm `"This password reset link is missing or has expired."` does not appear after update or subsequent sign-out.
