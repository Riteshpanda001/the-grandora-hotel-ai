# Supabase Authentication & RBAC Setup Guide — The Grandora Hotel

## 1. Architecture Overview

- **Frontend (`frontend/.env`):** Uses only client-safe variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`). Never expose `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `VITE_*`.
- **Backend (`backend/.env`):** Verifies user access tokens cryptographically via Supabase **ES256 JWKS** (`SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE=authenticated`, `SUPABASE_JWT_ALGORITHM=ES256`) and uses server-only `SUPABASE_SECRET_KEY` (`sb_secret_...`) for [manage_admin.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/scripts/manage_admin.py) and Auth Admin email verification fallback.
- **Role Source of Truth:** Strictly `app_metadata.role` (`"admin"` or `"guest"`). Public signups always create standard guests and can never elevate roles via `user_metadata` or requests.

---

## 2. Supabase Dashboard Configuration (`MANUAL ACTION REQUIRED`)

1. **Authentication → Providers → Email:**
   - Enable Email provider.
   - Enable **Confirm email** (`mailer_autoconfirm = false` — required for secure inquiry claiming).
   - Keep **Allow new users to sign up** enabled for guest self-registration.
2. **Authentication → Attack Protection / Passwords:**
   - Minimum password length: **`8`** characters.
   - Complexity: **Lowercase, uppercase, digits, and symbols** (aligned with `validateGuestPassword()` in `frontend/src/lib/redirect.ts`).
3. **Authentication → Emails / Security:**
   - Enable **Secure email change** (dual verification before `user.email` updates) and **Secure password change**.
4. **Authentication → URL Configuration:**
   - **Site URL:** `http://localhost:3000` (development) or `https://thegrandorahotel.com` (production).
   - **Additional Redirect URLs:**
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/auth/confirm`
     - `http://localhost:3000/reset-password`
     - Add corresponding `https://...` URLs for production.
5. **Project Origin Health:** Confirm your Supabase project is active and serving valid TLS on `https://<project-id>.supabase.co/auth/v1/.well-known/jwks.json` (`HTTP 200`, not `HTTP 526`).

---

## 3. Secure Administrator Provisioning (`manage_admin.py`)

Never create a public admin registration endpoint. Provision administrators only server-side after explicit approval:

```powershell
# Inspect current Supabase users & authoritative app_metadata.role (read-only)
python backend/scripts/manage_admin.py list

# Create a pre-verified administrator (password entered privately via interactive prompt)
python backend/scripts/manage_admin.py create --email admin@yourdomain.com --name "Hotel Administrator"

# Promote an existing guest account to administrator
python backend/scripts/manage_admin.py promote existing.user@yourdomain.com

# Demote an administrator back to standard guest
python backend/scripts/manage_admin.py demote admin@yourdomain.com
```

*(Note: After `promote` or `demote`, the user must click **Refresh Session** or sign out and sign back in so Supabase issues a fresh JWT containing the updated `app_metadata.role` claim.)*
