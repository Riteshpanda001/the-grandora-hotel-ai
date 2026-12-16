# Documentation Index — The Grandora Hotel

This directory organizes all architecture specifications, operational setup guides, management sign-off drafts, and historical engineering/security reports for **The Grandora Hotel** platform.

---

## 1. Current / Authoritative Documentation

Use these documents for active development, setup, operations, and deployment:

### Architecture & API Reference
- [ARCHITECTURE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/architecture/ARCHITECTURE.md) — Current full-stack topology (React 19 SPA, Express `:3000` gateway, FastAPI `:8000`, Supabase ES256 JWKS RBAC, SQLite schema v7, and 45-chunk RAG pipeline).
- [API_DOCUMENTATION.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/architecture/API_DOCUMENTATION.md) — Public, guest, and administrator API endpoints, headers, and status contracts.
- [Root README.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/README.md) & [Backend README.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/backend/README.md) — Project overview, folder structure, local development, and testing commands.

### Operational & Setup Guides (`docs/guides/`)
- [DEPLOYMENT_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/DEPLOYMENT_GUIDE.md) — Production build, Docker Compose orchestration, reverse-proxy settings, and launch checklist.
- [SUPABASE_SETUP_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/SUPABASE_SETUP_GUIDE.md) — Supabase Auth ES256 JWKS setup, URL redirects, password complexity, and `manage_admin.py` provisioning workflow.
- [EMAIL_SETUP_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/EMAIL_SETUP_GUIDE.md) — Supabase custom SMTP + backend Gmail/STARTTLS/SSL notification configuration.
- [BACKUP_RESTORE_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/BACKUP_RESTORE_GUIDE.md) — SQLite WAL online backup, pre-restore validation, and recovery commands.

### Property & Legal Management (`docs/management/`)
- [HOTEL_MANAGEMENT_APPROVAL.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/management/HOTEL_MANAGEMENT_APPROVAL.md) — Draft status tracker for hotel rates, GST/tax clauses, Wi-Fi/room details, and legal pages requiring management sign-off prior to public launch.

---

## 2. Historical Milestone, Audit & Security Reports

> **Note:** Reports under `docs/reports/` are **historical point-in-time records** preserved for traceability. Test counts (which grew across phases from `117` to `195+`), SQLite schema versions (`v1 -> v7`), and pre-reorganization component/doc paths in older reports reflect the repository state at the time each report was authored. Refer to **Section 1** above for current architecture and commands.

### Latest Verification Snapshots
- [ADMIN_DASHBOARD_ERROR_RESOLUTION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/ADMIN_DASHBOARD_ERROR_RESOLUTION_REPORT.md) — HTTP 502 fix, six Admin Dashboard sections, SMTP connectivity, and guest integration (`121` backend / `74` frontend passing tests, SQLite schema `v7`).
- [FINAL_LIVE_INTEGRATION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FINAL_LIVE_INTEGRATION_REPORT.md) — Live Supabase HTTP 200, Gemini generation, and SMTP verification summary.
- [SECURITY_AUDIT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/security/SECURITY_AUDIT.md) & [SECURITY_CLEANUP_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/security/SECURITY_CLEANUP_REPORT.md) — Security hardening controls, rotation notes, and bundle/Git hygiene audit.

### Complete Report Archive by Category

| Folder | Contents | Purpose |
| :--- | :--- | :--- |
| `docs/reports/development/` | [HOTEL_WEBSITE_COMPLETION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/HOTEL_WEBSITE_COMPLETION_REPORT.md), [RAG_ASSISTANT_COMPLETION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/RAG_ASSISTANT_COMPLETION_REPORT.md), [API_GATEWAY_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/API_GATEWAY_REPORT.md), [GUEST_DASHBOARD_COMPLETION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/GUEST_DASHBOARD_COMPLETION_REPORT.md), [INQUIRY_CLAIM_STEP5C_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/INQUIRY_CLAIM_STEP5C_REPORT.md), [ADMIN_DASHBOARD_COMPLETION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/ADMIN_DASHBOARD_COMPLETION_REPORT.md), [ADMIN_DASHBOARD_STEP6A_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/ADMIN_DASHBOARD_STEP6A_REPORT.md), [ADMIN_DASHBOARD_STEP6B_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/ADMIN_DASHBOARD_STEP6B_REPORT.md), [ADMIN_DASHBOARD_STEP6C_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/ADMIN_DASHBOARD_STEP6C_REPORT.md), [SUPABASE_CONFIGURATION_STEP7A_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/SUPABASE_CONFIGURATION_STEP7A_REPORT.md), [AUTH_VERIFICATION_STEP7B_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/development/AUTH_VERIFICATION_STEP7B_REPORT.md) | Feature delivery & phased step completion logs |
| `docs/reports/audit/` | [FEATURE_COMPLETENESS_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FEATURE_COMPLETENESS_REPORT.md), [MISSING_FEATURES_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/MISSING_FEATURES_REPORT.md), [PROJECT_AUDIT_AND_COMPLETENESS_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/PROJECT_AUDIT_AND_COMPLETENESS_REPORT.md), [FINAL_PROJECT_AUDIT_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FINAL_PROJECT_AUDIT_REPORT.md), [FINAL_AUDIT_PROGRESS.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FINAL_AUDIT_PROGRESS.md), [FULL_STACK_ANALYSIS_AND_FIX_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FULL_STACK_ANALYSIS_AND_FIX_REPORT.md), [ERROR_RESOLUTION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/ERROR_RESOLUTION_REPORT.md), [ADMIN_DASHBOARD_ERROR_RESOLUTION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/ADMIN_DASHBOARD_ERROR_RESOLUTION_REPORT.md), [FINAL_LIVE_INTEGRATION_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FINAL_LIVE_INTEGRATION_REPORT.md) | Full-stack audits & live integration fixes |
| `docs/reports/security/` | [SECURITY_AUDIT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/security/SECURITY_AUDIT.md), [SECURITY_CLEANUP_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/security/SECURITY_CLEANUP_REPORT.md) | Security hardening & secret hygiene reports |
| `docs/reports/testing/` | [TEST_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/testing/TEST_REPORT.md) | Test coverage & verification summary |
