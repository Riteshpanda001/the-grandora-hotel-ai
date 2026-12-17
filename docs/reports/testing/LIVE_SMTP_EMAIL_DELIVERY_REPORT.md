# Step 2D — Live SMTP Email Delivery Verification Report — The Grandora Hotel

**Date:** 2026-12-17  
**Phase:** Step 2D — Controlled Live SMTP Email Delivery Testing  
**Test Inquiry Reference:** `<VERIFIED_TEST_INQUIRY_REF>`  
**Status:** **Completed (`3/3` Live Test Emails Delivered & Owner-Verified via Screenshots, `198/198` Automated Tests Passed)**

---

## 1. Executive Summary

- Live transactional SMTP delivery (`smtp.gmail.com:587`, `TLSv1.3`, `STARTTLS`, dedicated Google App Password) succeeded end-to-end across the authenticated application workflow.
- The controlled guest inquiry **`<VERIFIED_TEST_INQUIRY_REF>`** was created via authenticated guest login, stored atomically in SQLite with verified guest UUID ownership (`<VERIFIED_GUEST_USER_UUID>`), displayed in both Guest Dashboard and Admin Dashboard, updated by Admin to `Contacted`, and synchronized back to Guest Dashboard.
- All **three** intended live emails (Guest Acknowledgment, Administrator Alert, Guest Status Update) were accepted by Gmail SMTP (`outcome='sent'`) **and** confirmed received in inbox/email screenshots by the project owner.
- All **`198 / 198`** automated backend and frontend tests, dependency CVE audits (`pip-audit` & `npm audit`: `0` vulnerabilities), production build, and SQLite/vector-store integrity checks passed.

---

## 2. Live Inquiry & Email Delivery Verification (`<VERIFIED_TEST_INQUIRY_REF>`)

### A. Inquiry Record Details (`backend/data/grandora.db`)
- **Total inquiries in SQLite:** `2` (`<VERIFIED_TEST_INQUIRY_REF>` + pre-existing `<HISTORICAL_INQUIRY_REF>`)
- **`<VERIFIED_TEST_INQUIRY_REF>` Verified Record:**
  - **Guest Name:** `<VERIFIED_GUEST_NAME>` (`user_id` bound to authenticated Supabase UUID `<VERIFIED_GUEST_USER_UUID>`; `claim_token_hash = NULL`)
  - **Room / Inquiry Type:** `deluxe-room` (`Deluxe Room`) / `Reservation Inquiry`
  - **Guests & Dates:** `2` guests, `2026-12-21` to `2026-12-23`
  - **Status Transition:** `Pending Confirmation` → `Contacted` (updated by `thegrandorahotel@gmail.com`)
  - **Audit Trail (`audit_logs`):** `INQUIRY_CREATED` (`actor_role: guest`, `2026-12-17T14:18:13.651453+00:00`) and `INQUIRY_UPDATED` (`actor_role: admin`, `status: Contacted`, `2026-12-17T14:24:22.284059+00:00`)

### B. SMTP Acceptance vs. Owner-Confirmed Inbox Receipt

| Email Type | Dispatch Key (`notification_dispatches`) | Recipient | SQLite Outcome | Owner-Verified Receipt |
| :--- | :--- | :--- | :--- | :--- |
| **1. Administrator Alert** | `inquiry_logged:admin:<VERIFIED_TEST_INQUIRY_REF>:thegrandorahotel@gmail.com` | `thegrandorahotel@gmail.com` | `'sent'` (`2026-12-17T14:18:13.666615Z`) | **Confirmed received** (owner browser & email screenshots) |
| **2. Guest Acknowledgment** | `inquiry_logged:guest:<VERIFIED_TEST_INQUIRY_REF>:<VERIFIED_GUEST_EMAIL>` | `<VERIFIED_GUEST_EMAIL>` | `'sent'` (`2026-12-17T14:18:17.875852Z`) | **Confirmed received** (owner browser & email screenshots) |
| **3. Guest Status Update (`Pending Confirmation` → `Contacted`)** | `inquiry_status:<VERIFIED_TEST_INQUIRY_REF>:2026-12-17T14:24:22.274008+00:00:pending confirmation->contacted` | `<VERIFIED_GUEST_EMAIL>` | `'sent'` (`2026-12-17T14:24:22.305251Z`) | **Confirmed received** (owner browser & email screenshots) |

- **Additional Observation on Pre-Existing Inquiry (`<HISTORICAL_INQUIRY_REF>`):** During manual browser admin testing at `14:24:29Z`, pre-existing inquiry `<HISTORICAL_INQUIRY_REF>` (`Private Event`, `executive-suite`) was also updated from `Confirmed` to `Contacted` (`updated_by: thegrandorahotel@gmail.com`), logging `notification_dispatches` row `inquiry_status:<HISTORICAL_INQUIRY_REF>:2026-12-17T14:24:29.498127+00:00:confirmed->contacted` (`outcome='sent'`). Neither `<HISTORICAL_INQUIRY_REF>` nor `<VERIFIED_TEST_INQUIRY_REF>` was archived, deleted, or modified after testing.
- **Privacy & Content Safety:** Both `admin_notes` (`""`) and `claim_token_hash` remained protected, internal notes are explicitly excluded in `EmailService`, and clear non-confirmed-booking / non-payment notices are included in guest templates.

---

## 3. Duplicate Prevention & Restart-Safe Tracking

- **Durable SQLite Dedup (`notification_dispatches`):** All dispatch keys are reserved atomically via `INSERT OR IGNORE INTO notification_dispatches` (`dispatch_key` primary key) prior to SMTP transmission, preventing duplicate emails across concurrent `PATCH` calls, duplicate form submissions, and backend restarts.
- **Transition Guard (`backend/app/api/inquiries.py` & `inquiry_repo.py`):** Status notifications are queued only when `new_status.lower() != previous_status.lower()` inside `repo.update_with_previous()`, so repeating `"Contacted"` on `<VERIFIED_TEST_INQUIRY_REF>` (or updating only `adminNotes`) triggers zero emails.
- **Automated Concurrency & Restart Verification:** Verified by `test_durable_dedup_survives_restart_and_concurrent_updates_send_once` and `test_status_update_notifies_guest_only_on_status_change_and_redacts_internal_notes` inside the passing `122`-test backend suite.

---

## 4. Database, Assets & Live Server Verification

| Component | Verified Result |
| :--- | :--- |
| SQLite Integrity (`backend/data/grandora.db`) | `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0` violations |
| Schema Version | Version **`7`** (`schema_migrations`) |
| Inquiries Count | **`2`** (`<HISTORICAL_INQUIRY_REF>` and `<VERIFIED_TEST_INQUIRY_REF>`, both preserved) |
| Notification Dispatches (`notification_dispatches`) | **`4`** rows total (`3` for `<VERIFIED_TEST_INQUIRY_REF>`, `1` for `<HISTORICAL_INQUIRY_REF>`, all `outcome='sent'`) |
| Backups (`backend/data/backups/`) | **`7`** top-level items (`12` total items including `pre_phase3/`), preserved untouched |
| Vector Store (`backend/vector_store/store_info.json`) | **`45`** chunks, `FastLocalEmbedding`, dimension **`384`** |
| Live FastAPI (`http://127.0.0.1:8000/api/ready`) | HTTP **`200`** (`ready: true`, `database_connected: true`, `schema_version: 7`, `indexed_chunks: 45`) |
| Live Express Gateway (`http://localhost:3000/api/health`) | HTTP **`200`** |

---

## 5. Final Regression & Security Audit Results

| Check | Command | Verified Result |
| :--- | :--- | :--- |
| Python dependency integrity | `python -m pip check` | Passed (`No broken requirements found.`) |
| Python bytecode compilation | `python -m compileall -q backend/app backend/scripts` | Passed (exit code `0`) |
| Backend unit & integration tests | `python -m pytest backend/tests/ -v` | **122 / 122 passed** (`7` warnings, `22.09s`) |
| Frontend TypeScript validation | `npm --prefix frontend run lint` (`tsc --noEmit`) | **0 errors** |
| Frontend Vitest suite | `npm --prefix frontend test` | **76 / 76 passed** across `12` test files (`13.79s`) |
| Frontend & server production build | `npm --prefix frontend run build` | Passed (`vite build` in `1.09s` + `tsc -p tsconfig.server.json`) |
| **Combined Automated Tests** | Backend + Frontend | **198 / 198 passed** |
| Backend Python CVE audit | `python -m pip_audit -r backend/requirements.txt --progress-spinner off` | **`No known vulnerabilities found`** (`0`) |
| Frontend npm CVE audit | `npm --prefix frontend audit --json` | **`0` vulnerabilities** |

---

## 6. Remaining Limitations & Readiness Metrics

### Remaining Limitations
1. **Local Development Hosts:** Live tests ran against `http://localhost:3000` and `http://127.0.0.1:8000`; production HTTPS/TLS termination, production domain CORS/trusted-proxy CIDRs, and custom-domain SPF/DKIM/DMARC DNS records remain for production deployment.
2. **Test Inquiry Cleanup Decision:** `<VERIFIED_TEST_INQUIRY_REF>` remains retained in `grandora.db` (alongside `<HISTORICAL_INQUIRY_REF>` at `Contacted`) pending owner instruction; neither record was modified or deleted without approval.
3. **Upcoming AI/RAG Phase:** Gemini and RAG pipeline refinements are queued for **Step 3** (awaiting explicit approval).

### Updated Readiness & Completion Metrics

| Dimension | Before Step 2D | After Step 2D | Basis |
| :--- | :--- | :--- | :--- |
| **Security Readiness** | `96.43%` (`13.5 / 14`) | **`96.43%` (`13.5 / 14`)** | All `backend/requirements.txt` & `npm` CVEs (`0`), live Gmail `TLSv1.3`/`STARTTLS`, and email privacy controls verified. Final `0.5` remains production HTTPS/TLS deployment hardening. |
| **Overall Project Completion** | `89.54%` | **`91.20%`** | End-to-end transactional inquiry + SMTP email delivery, guest/admin synchronization, and `198 / 198` passing automated tests verified in live execution. |
