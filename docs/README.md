# Documentation Index — The Grandora Hotel

This directory organizes all architecture specifications, operational setup guides, management sign-off drafts, and historical engineering/security reports for **The Grandora Hotel** platform.

---

## 1. Current / Authoritative Documentation

Use these documents for active development, setup, operations, and deployment:

### Architecture & API Reference
- [ARCHITECTURE.md](./architecture/ARCHITECTURE.md) — Current full-stack topology (React 19 SPA, Express `:3000` gateway, FastAPI `:8000`, Supabase ES256 JWKS RBAC, SQLite schema v7, multilingual Hindi/Odia normalization, and 45-chunk RAG pipeline).
- [API_DOCUMENTATION.md](./architecture/API_DOCUMENTATION.md) — Public, guest, and administrator API endpoints, headers, and status contracts.
- [Root README.md](../README.md) & [Backend README.md](../backend/README.md) — Project overview, folder structure, local development, and testing commands.

### Operational & Setup Guides (`docs/guides/`)
- [DEPLOYMENT_GUIDE.md](./guides/DEPLOYMENT_GUIDE.md) — Production build, Docker Compose orchestration, reverse-proxy settings, and launch checklist.
- [SUPABASE_SETUP_GUIDE.md](./guides/SUPABASE_SETUP_GUIDE.md) — Supabase Auth ES256 JWKS setup, URL redirects, password complexity, and `manage_admin.py` provisioning workflow.
- [EMAIL_SETUP_GUIDE.md](./guides/EMAIL_SETUP_GUIDE.md) — Supabase custom SMTP + backend Gmail/STARTTLS/SSL notification configuration.
- [BACKUP_RESTORE_GUIDE.md](./guides/BACKUP_RESTORE_GUIDE.md) — SQLite WAL online backup, pre-restore validation, and recovery commands.

### Property & Legal Management (`docs/management/`)
- [HOTEL_MANAGEMENT_APPROVAL.md](./management/HOTEL_MANAGEMENT_APPROVAL.md) — Draft status tracker for hotel rates, GST/tax clauses, Wi-Fi/room details, and legal pages requiring management sign-off prior to public launch.

---

## 2. Historical Milestone, Audit & Security Reports

> **Note:** Reports under `docs/reports/` are **historical point-in-time records** preserved for traceability. Test counts (which grew across phases from `117` to `206` / `127` backend + `79` frontend), SQLite schema versions (`v1 -> v7`), and pre-reorganization component paths in older reports reflect the repository state at the time each report was authored. Refer to **Section 1** above for current architecture and commands.

### Latest Verification Snapshots
- [STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md](./reports/audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md) — Step 6 full repository audit, feature matrix, security review, isolated backup recovery, GitHub readiness, and production deployment checklist.
- [MULTILINGUAL_RAG_VERIFICATION_REPORT.md](./reports/testing/MULTILINGUAL_RAG_VERIFICATION_REPORT.md) — Multilingual RAG (`85`-case deterministic benchmark `85/85` + separated `8/8` controlled live Hindi/Odia Gemini sample).
- [STEP5_LIVE_INTEGRATION_E2E_REPORT.md](./reports/testing/STEP5_LIVE_INTEGRATION_E2E_REPORT.md) — Live Playwright E2E, `20/20` live HTTP security probes, and runtime preservation verification.
- [SECURITY_AUDIT.md](./reports/security/SECURITY_AUDIT.md) & [SECURITY_CLEANUP_REPORT.md](./reports/security/SECURITY_CLEANUP_REPORT.md) — Security hardening controls, rotation notes, and bundle/Git hygiene audit.

### Complete Report Archive by Category

| Folder | Contents | Purpose |
| :--- | :--- | :--- |
| `docs/reports/development/` | [HOTEL_WEBSITE_COMPLETION_REPORT.md](./reports/development/HOTEL_WEBSITE_COMPLETION_REPORT.md), [RAG_ASSISTANT_COMPLETION_REPORT.md](./reports/development/RAG_ASSISTANT_COMPLETION_REPORT.md), [STEP3_RAG_AND_GEMINI_IMPROVEMENTS_REPORT.md](./reports/development/STEP3_RAG_AND_GEMINI_IMPROVEMENTS_REPORT.md), [STEP4_UI_UX_IMPROVEMENTS_REPORT.md](./reports/development/STEP4_UI_UX_IMPROVEMENTS_REPORT.md), [STEP4B_FINAL_UI_UX_COMPLETION_REPORT.md](./reports/development/STEP4B_FINAL_UI_UX_COMPLETION_REPORT.md), [API_GATEWAY_REPORT.md](./reports/development/API_GATEWAY_REPORT.md), [GUEST_DASHBOARD_COMPLETION_REPORT.md](./reports/development/GUEST_DASHBOARD_COMPLETION_REPORT.md), [INQUIRY_CLAIM_STEP5C_REPORT.md](./reports/development/INQUIRY_CLAIM_STEP5C_REPORT.md), [ADMIN_DASHBOARD_COMPLETION_REPORT.md](./reports/development/ADMIN_DASHBOARD_COMPLETION_REPORT.md), [ADMIN_DASHBOARD_STEP6A_REPORT.md](./reports/development/ADMIN_DASHBOARD_STEP6A_REPORT.md), [ADMIN_DASHBOARD_STEP6B_REPORT.md](./reports/development/ADMIN_DASHBOARD_STEP6B_REPORT.md), [ADMIN_DASHBOARD_STEP6C_REPORT.md](./reports/development/ADMIN_DASHBOARD_STEP6C_REPORT.md), [SUPABASE_CONFIGURATION_STEP7A_REPORT.md](./reports/development/SUPABASE_CONFIGURATION_STEP7A_REPORT.md), [AUTH_VERIFICATION_STEP7B_REPORT.md](./reports/development/AUTH_VERIFICATION_STEP7B_REPORT.md) | Feature delivery & phased step completion logs |
| `docs/reports/audit/` | [STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md](./reports/audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md), [FINAL_PROJECT_AUDIT_REPORT.md](./reports/audit/FINAL_PROJECT_AUDIT_REPORT.md), [PROJECT_COMPLETION_PERCENTAGE_REPORT.md](./reports/audit/PROJECT_COMPLETION_PERCENTAGE_REPORT.md), [PROJECT_AUDIT_AND_COMPLETENESS_REPORT.md](./reports/audit/PROJECT_AUDIT_AND_COMPLETENESS_REPORT.md), [FEATURE_COMPLETENESS_REPORT.md](./reports/audit/FEATURE_COMPLETENESS_REPORT.md), [MISSING_FEATURES_REPORT.md](./reports/audit/MISSING_FEATURES_REPORT.md), [FULL_STACK_ANALYSIS_AND_FIX_REPORT.md](./reports/audit/FULL_STACK_ANALYSIS_AND_FIX_REPORT.md), [ERROR_RESOLUTION_REPORT.md](./reports/audit/ERROR_RESOLUTION_REPORT.md), [FINAL_AUDIT_PROGRESS.md](./reports/audit/FINAL_AUDIT_PROGRESS.md), [ADMIN_DASHBOARD_ERROR_RESOLUTION_REPORT.md](./reports/audit/ADMIN_DASHBOARD_ERROR_RESOLUTION_REPORT.md), [FINAL_LIVE_INTEGRATION_REPORT.md](./reports/audit/FINAL_LIVE_INTEGRATION_REPORT.md) | Full-stack audits & live integration fixes |
| `docs/reports/security/` | [SECURITY_AUDIT.md](./reports/security/SECURITY_AUDIT.md), [SECURITY_CLEANUP_REPORT.md](./reports/security/SECURITY_CLEANUP_REPORT.md), [FINAL_SECURITY_AND_GIT_CLEANUP_REPORT.md](./reports/security/FINAL_SECURITY_AND_GIT_CLEANUP_REPORT.md), [SECURITY_REMEDIATION_COMPLETION_REPORT.md](./reports/security/SECURITY_REMEDIATION_COMPLETION_REPORT.md), [FINAL_GITHUB_PUBLICATION_READINESS_REPORT.md](./reports/security/FINAL_GITHUB_PUBLICATION_READINESS_REPORT.md), [GITHUB_PUBLICATION_COMPLETION_REPORT.md](./reports/security/GITHUB_PUBLICATION_COMPLETION_REPORT.md), [PYTHON_DEPENDENCY_REMEDIATION_REPORT.md](./reports/security/PYTHON_DEPENDENCY_REMEDIATION_REPORT.md), [SMTP_VERIFICATION_REPORT.md](./reports/security/SMTP_VERIFICATION_REPORT.md) | Security hardening, dependency CVE remediation & secret hygiene reports |
| `docs/reports/testing/` | [MULTILINGUAL_RAG_VERIFICATION_REPORT.md](./reports/testing/MULTILINGUAL_RAG_VERIFICATION_REPORT.md), [STEP5_LIVE_INTEGRATION_E2E_REPORT.md](./reports/testing/STEP5_LIVE_INTEGRATION_E2E_REPORT.md), [STEP3B_FINAL_RAG_EVALUATION_REPORT.md](./reports/testing/STEP3B_FINAL_RAG_EVALUATION_REPORT.md), [RESPONSIVE_ACCESSIBILITY_TEST_REPORT.md](./reports/testing/RESPONSIVE_ACCESSIBILITY_TEST_REPORT.md), [LIVE_SMTP_EMAIL_DELIVERY_REPORT.md](./reports/testing/LIVE_SMTP_EMAIL_DELIVERY_REPORT.md), [TEST_REPORT.md](./reports/testing/TEST_REPORT.md) | Test coverage, RAG benchmarks & live verification reports |
