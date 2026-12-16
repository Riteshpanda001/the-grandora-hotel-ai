# Security Audit Report — The Grandora Hotel

**Audit Date:** 2026-12-16  
**Scope:** Application security verification across authentication, RBAC, Express gateway, SQLite persistence, durable notifications, RAG prompt guardrails, production bundle hygiene, Git history, and Docker configuration.

---

## 1. Security Controls Verified (`PASS`)

| Control | Implementation Details | Verification Evidence |
| :--- | :--- | :--- |
| **ES256 JWKS JWT Verification** | `backend/app/core/auth.py` validates JWT signature, issuer, audience (`authenticated`), expiry, subject, and strict `["ES256", "RS256"]` allowlist via cached JWKS with single-retry rotation; refuses `alg=none`, `jku`/`x5u`, and legacy HS256 secret fallbacks. | `test_security_hardening.py`, `test_auth_rbac.py`, `test_admin_provisioning.py` |
| **Role-Based Access Control (RBAC)** | Strictly inspects authoritative `app_metadata.role` and every `app_metadata.roles` entry; ignores client-writable `user_metadata`; rejects guests with HTTP `403` and missing/invalid JWTs with HTTP `401`. | `test_auth_rbac.py`, `test_audit.py`, `test_security_hardening.py` |
| **Public Registration Anti-Enumeration** | [GuestAuthModal.tsx](file:///d:/PROJECTS/The%20Grandora Hotel/frontend/src/components/GuestAuthModal.tsx) routes duplicate signup attempts (`identities: []` / `"already registered"`) identically to neutral `verification-pending` guidance. | `GuestAuthStep5A.test.tsx` |
| **Secure Email & Password Updates** | Enforces `8–72` chars (`upper`, `lower`, `digit`, `symbol`), preserves `#dashboard-email` read-only until Supabase confirmation (`new_email`), and verifies `/auth/confirm` `email_change` OTP callbacks cleanly. | `GuestDashboardStep5B.test.tsx`, `AuthRouting.test.tsx` |
| **Internal API Key Enforcement** | `REQUIRE_API_KEY=true` active in `backend/.env`; `INTERNAL_API_KEY` synced with `backend/.env` `API_KEY` using `hmac.compare_digest()`; Express strips browser-supplied `x-api-key` and injects the server-side key only; `/api/health/knowledge` requires admin + API key. | `Gateway.test.ts`, `test_security_hardening.py`, live `:3011 -> :8011` (`401` direct without key/JWT) |
| **Trusted Proxies, Rate Limits & CORS** | `rate_limit.py` trusts `X-Forwarded-For` solely from `TRUSTED_PROXIES` CIDRs; Express enforces `trust proxy` configuration and explicit CORS origin allowlists (`*` stripped). | `test_security_hardening.py`, `Gateway.test.ts` |
| **Anonymous Chat & Claim Token Isolation** | Anonymous chats bound to `HttpOnly; SameSite=Lax` (`Secure` in prod) `grandora_chat_secret` cookie with CSRF origin checks and `deleted_at` tombstones; anonymous inquiries issue 256-bit SHA-256-hashed single-use `claimToken` (`24h` TTL) bound atomically via verified email + token. | `test_inquiry_claim_step5c.py`, `test_security_hardening.py`, `InquiryClaimStep5C.test.tsx` |
| **SQL Injection, XSS, CSV Formula Injection & Header Safety** | All SQLite queries are parameterized; React escapes DOM rendering; audit CSV export neutralizes `=`, `+`, `-`, `@`, tab/CR leading payloads; `EmailService` strips CR/LF/NUL headers; FastAPI disables `/docs`/`/redoc` in production (`DEBUG=false`) and `SensitiveDataFilter` redacts JWTs/API keys from logs. | `test_audit_health_step6d.py`, `test_email_notifications.py`, `test_security_hardening.py` |
| **Production Bundle & Env Exclusions** | `.gitignore` and `.dockerignore` exclude `.env*` (`!.env.example`), DBs, backups, caches, and build outputs; fresh `frontend/dist/` contains `0` backend keys/secrets. | `test_audit.py`, bundle scan on `frontend/dist/` |

---

## 2. Git History & Credential Rotation Findings

- **Working Tree Tracked Files:** `backend/.env` and `frontend/.env` are untracked and ignored by Git (`frontend/.env.example` placeholder leak fixed previously).
- **Historical Commits (`154879f`, `0c55a60`, `81bfeac`, `e4c066c`):**
  - **Vendor Keys:** `0` vendor prefixes (`AIza...`, `xai-...`, `sb_secret_...`, PEM private keys) exist in Git history.
  - **Legacy Defaults & Sample Data (`PARTIAL` / Pending History Purge Only If Repo Goes Public):** Legacy default strings (`SECRET_KEY`, `API_KEY` — already rotated in live `.env` files) and deleted sample inquiry files (`backend/vector_store/inquiries.db`, `inquiries.json.bak.*`) remain in commit `e4c066c` (deleted in working tree; history was **not** rewritten without explicit approval).
- **Optional Grok Key (`GROK_API_KEY`):** Failed live xAI validation (`HTTP 400`); rotate only if enabling Grok (active Gemini `gemini-flash-latest` is independent).
- **External Hosted Blocker (`MANUAL ACTION REQUIRED`):** On 2026-12-16, live HTTPS requests to `jdhgylaxvtgycftitoxn.supabase.co` failed Cloudflare origin validation (`HTTP 526 Invalid SSL certificate`), preventing live hosted JWKS/Admin verification until resolved in Supabase Dashboard.
