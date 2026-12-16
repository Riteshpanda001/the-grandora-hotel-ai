# Missing Features & Operational Gaps Report — The Grandora Hotel

**Date:** 2026-12-16

---

## 1. Missing Code Features Resolved During This Audit

| Feature Name | Previous Status | Root Cause | Implemented Solution | Verification | Current Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Guest Inquiry Acknowledgement Email** | **MISSING** | `EmailService.notify_inquiry_logged()` sent only the Front Desk alert despite its docstring. | Added non-blocking guest confirmation email with Reference ID, stay summary, and non-confirmed booking disclaimer in [email_service.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/app/services/email_service.py). | `test_email_notifications.py` | **COMPLETE** (Mocked SMTP) |
| **Inquiry Status-Change Notification & Restart-Safe Dedup** | **MISSING** | `PATCH /api/inquiries/{reference_id}` lacked status-transition email notifications, atomic `previous_status` capture, and persistent dedup storage. | Added migration `v7` (`notification_dispatches`), `InquiryRepository.update_with_previous()`, and `EmailService.notify_inquiry_status_updated()`. | `test_email_notifications.py` | **COMPLETE** (Mocked SMTP) |
| **Secure Email Address Change** | **MISSING** *(Deferred from Step 5D)* | No `updateEmail` method on `AuthContext` or UI workflow in `GuestDashboard`; `verifyOtp` omitted `'email_change'`. | Added `updateEmail()`, `email_change` OTP + `authLinkNotice` support, and **Change Email Address** (`New Sign-In Email`) UI in [GuestDashboard.tsx](file:///d:/PROJECTS/The%20Grandora%20Hotel/frontend/src/components/GuestDashboard.tsx). | `GuestDashboardStep5B.test.tsx` | **COMPLETE** (Mocked Auth) |
| **Registration Anti-Enumeration** | **BROKEN / PRIVACY GAP** | `GuestAuthModal.tsx` returned explicit `"already exists"` errors on duplicate registration. | Unified duplicate signup error / `identities: []` handling into neutral `verification-pending` flow. | `GuestAuthStep5A.test.tsx` | **COMPLETE** (Mocked Auth) |
| **Private Backend Docker Networking** | **PARTIALLY COMPLETE** | `docker-compose.yml` published port `8000` externally and lacked Docker bridge CIDRs in `TRUSTED_PROXIES`. | Switched backend to internal `expose: ["8000"]` and configured private proxy CIDRs. | Inspected [docker-compose.yml](file:///d:/PROJECTS/The%20Grandora%20Hotel/docker-compose.yml) | **COMPLETE** |

---

## 2. Remaining Non-Code Gaps (Requiring Manual Setup / Approval)

| Item | Classification | Root Cause | Priority | Required Manual Action |
| :--- | :--- | :--- | :--- | :--- |
| **Hosted Supabase Project SSL (`HTTP 526`)** | **MANUAL CONFIGURATION REQUIRED** | Live origin `jdhgylaxvtgycftitoxn.supabase.co` currently returns Cloudflare `Error 526: Invalid SSL certificate`. | **Critical** | Restore/verify active Supabase project & origin TLS certificate in Supabase Dashboard. |
| **Approved Admin & Live Guest Accounts** | **MANUAL CONFIGURATION REQUIRED** | `0` users exist; account creation requires explicit owner approval. | **High** | Approve admin email and run `python backend/scripts/manage_admin.py create --email <EMAIL> --name "<NAME>"`. |
| **Supabase Redirect URLs & Auth Toggles** | **MANUAL CONFIGURATION REQUIRED** | Dashboard toggles/redirect allowlist live outside repo code. | **High** | Confirm `Site URL`, `/auth/callback`, `/auth/confirm`, `/reset-password`, `Confirm email`, `Secure email change`. |
| **External SMTP Credentials** | **MANUAL CONFIGURATION REQUIRED** | `SMTP_HOST`/`SMTP_USER`/`SMTP_PASSWORD` intentionally omitted from `.env`. | **Medium** | Configure valid Google App Password (or approved SMTP relay) in `backend/.env`. |
| **Optional `GROK_API_KEY` Rotation** | **MANUAL CONFIGURATION REQUIRED** | Configured key returned `400 Incorrect API key provided`. | **Low** | Rotate only if Grok is needed (Gemini `gemini-flash-latest` is active). |
| **Hotel Business & Legal Draft Sign-Off** | **MANUAL CONFIGURATION REQUIRED** | Knowledge Base v4.0 retains `PENDING CONFIRMATION` legal/rate/policy items. | **High** | Management approval per [HOTEL_MANAGEMENT_APPROVAL.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/management/HOTEL_MANAGEMENT_APPROVAL.md). |
| **Interactive Chrome Visual QA** | **NOT TESTED** | Host Chrome remote debugging (`DevToolsActivePort`) unavailable. | **Medium** | Manual desktop/mobile check across `320px–1920px`. |
| **Payments & Real-Time Inventory** | **OUT OF SCOPE** | Inquiry workflow design avoids unapproved payment/PMS integrations. | N/A | Intentionally excluded. |
