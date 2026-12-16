# Email & Notification Setup Guide — The Grandora Hotel

## 1. Separation of Responsibilities

1. **Supabase Auth Emails (Signup Verification, Password Recovery, Email Change):** Sent directly by Supabase Auth GoTrue using either Supabase's default rate-limited mailer or custom SMTP configured in **Supabase Dashboard → Authentication → SMTP Settings**.
2. **Backend Inquiry Notifications (Management Alert, Guest Acknowledgement, Status Updates):** Sent asynchronously (`BackgroundTasks`) and best-effort by [email_service.py](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/app/services/email_service.py) when configured in `backend/.env`. Notification failures are safely logged without exposing passwords and **never** cause inquiry records to be lost.

---

## 2. Required Backend SMTP Environment Variables

Configure these keys in `backend/.env` (never commit `.env` to Git):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
SMTP_USER=your-hotel-mailbox@gmail.com
SMTP_PASSWORD=your-16-char-google-app-password
SMTP_FROM_EMAIL=your-hotel-mailbox@gmail.com
SMTP_ADMIN_EMAIL=your-admin-email@gmail.com
```

### Transport Compatibility
- **Port `587` (`SMTP_USE_TLS=true`):** Uses standard `smtplib.SMTP` followed by `STARTTLS` (recommended for Gmail / SendGrid / Mailgun / Amazon SES).
- **Port `465`:** Automatically uses implicit `smtplib.SMTP_SSL` TLS connections.

---

## 3. Resolving Gmail `535-5.7.8 Username and Password not accepted` (BadCredentials)

Standard Google account passwords are rejected by Gmail SMTP when 2-Step Verification or modern security policies are enabled. To configure Gmail safely:

1. Open your Google Account → **Security** → Enable **2-Step Verification** (if not already enabled).
2. Navigate to **Security → App passwords** (or search *App passwords* in Google Account settings).
3. Create a dedicated App Password (e.g., `"Grandora Hotel Backend"`).
4. Copy the generated **16-character App Password** (removing spaces) into `SMTP_PASSWORD` in `backend/.env`, and ensure `SMTP_USER` matches that Google account email (`SMTP_FROM_EMAIL` should match `SMTP_USER` to avoid DMARC/sender rejection).
5. Restart the FastAPI backend.

*(Alternatively, for high-volume production delivery, use an approved transactional SMTP provider such as Amazon SES, Postmark, Resend, or SendGrid with verified domain DKIM/SPF records.)*

---

## 4. Duplicate Notification & Privacy Safeguards

- **Durable Restart-Safe Deduplication:** Every notification reserves a unique `dispatch_key` in SQLite table `notification_dispatches` (`schema_migrations` v7):
  - `inquiry_logged:admin:<refId>:<email>`
  - `inquiry_logged:guest:<refId>:<email>`
  - `inquiry_status:<refId>:<updatedAt>:<prevStatus>-><newStatus>`
- **Notes-Only & Concurrency Protection:** `PATCH /api/inquiries/{reference_id}` uses atomic `InquiryRepository.update_with_previous()` so updating `adminNotes`/`assignedStaff` or concurrent identical status updates do not fire duplicate emails.
- **Privacy & Safety:** Internal `adminNotes` and `assignedStaff` are never sent to guests, CRLF/NUL characters are stripped from headers, and all guest emails explicitly preserve the Front Desk written-confirmation policy.
