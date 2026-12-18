# Production Deployment Guide — The Grandora Hotel

> **IMPORTANT:** Do **not** deploy publicly until all prerequisites in [STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md](../reports/audit/STEP6_FINAL_AUDIT_AND_RELEASE_READINESS_REPORT.md) (including Supabase origin SSL `HTTP 200`, Dashboard redirect URLs, Admin account provisioning, and [HOTEL_MANAGEMENT_APPROVAL.md](../management/HOTEL_MANAGEMENT_APPROVAL.md)) are completed.

---

## 1. Pre-Deployment Checklist

1. **Resolve Hosted Supabase Health:** Verify `https://<project-id>.supabase.co/auth/v1/.well-known/jwks.json` returns `HTTP 200` (valid origin SSL) and Dashboard URLs include your HTTPS origin (`/auth/callback`, `/auth/confirm`, `/reset-password`).
2. **Environment Secrets (Strict Server-Side Separation):**
   - **`backend/.env`** (or runtime secrets store):
     - `ENVIRONMENT=production`, `DEBUG=false`
     - `SECRET_KEY`: strong random `>=32`-byte secret
     - `REQUIRE_API_KEY=true` and `API_KEY`: matching 256-bit random gateway key
     - `CORS_ORIGINS='["https://thegrandorahotel.com","https://www.thegrandorahotel.com"]'` (explicit HTTPS origins, never `"*"`)
     - `TRUSTED_PROXIES`: explicit proxy IP/CIDRs (Docker Compose pre-configures `["127.0.0.1","::1","172.16.0.0/12","10.0.0.0/8"]`)
     - `SUPABASE_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE=authenticated`, `SUPABASE_JWT_ALGORITHM=ES256`, `SUPABASE_SECRET_KEY`
     - `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_FALLBACK_MODELS=["gemini-flash-lite-latest","gemini-3-flash-preview"]`
     - Optional `SMTP_*` keys for live inquiry acknowledgements & status notifications (see [EMAIL_SETUP_GUIDE.md](./EMAIL_SETUP_GUIDE.md))
   - **`frontend/.env`**:
     - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` ONLY (client-safe build vars)
     - `INTERNAL_API_KEY` matching backend `API_KEY` (server-side only; never `VITE_` prefixed)
     - `TRUST_PROXY=true` when behind Nginx/Cloudflare/ALB TLS termination
3. **Provision Administrator Account:** Run `python backend/scripts/manage_admin.py create --email <ADMIN_EMAIL> --name "<NAME>"` after approval.

---

## 2. Recommended Deployment Architecture & Docker Compose

### Fastest Safe Option: Single-Host Stateful Docker VPS + Automatic TLS Reverse Proxy

Because The Grandora Hotel uses single-file SQLite WAL persistence (`grandora.db` with `DatabaseManager._write_lock`), an on-disk vector store (`backend/vector_store/`), and per-process rate limiters, the **fastest and safest production architecture** is **one stateful Linux VPS/VM (Docker Engine + Compose v2) fronted by Caddy (automatic Let's Encrypt HTTPS) or Nginx + Certbot**:
- Avoids multi-replica SQLite write lock contention without rewriting persistence.
- Keeps FastAPI internal (`expose: ["8000"]`) while exposing Express on `127.0.0.1:3000` behind TLS.
- Preserves SQLite and the `45`-chunk vector store across container rebuilds on named volumes `grandora_data` and `grandora_vector_store`.

*(Multi-replica horizontal scaling later requires migrating SQLite + in-memory rate limits to PostgreSQL and Redis.)*

```caddyfile
# Example /etc/caddy/Caddyfile (automatic HTTPS + zero-buffer SSE streaming)
thegrandorahotel.com, www.thegrandorahotel.com {
    reverse_proxy 127.0.0.1:3000 {
        flush_interval -1
    }
}
```

### Exact Container Build, Verification & Off-Host Backup Commands

`docker-compose.yml` exposes only the Express Gateway (`:3000`) while keeping FastAPI (`backend`) internal (`expose: ["8000"]`) with persistent named volumes `grandora_data` and `grandora_vector_store`.

```bash
# 1. Validate compose config without exposing secrets
docker compose --env-file ./frontend/.env config --quiet

# 2. Build & start passing frontend/.env so Vite bakes client-safe VITE_SUPABASE_* values at build time
docker compose --env-file ./frontend/.env up -d --build

# 3. Inspect container state and readiness through Express
docker compose ps
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS http://127.0.0.1:3000/api/ready

# 4. Daily SQLite backup & host volume snapshot (schedule off-host transfer via cron)
docker compose exec -T backend python scripts/migrate_inquiries.py db-backup
docker run --rm -v grandora_data:/data:ro -v /var/backups/grandora:/backup alpine \
  tar -czf /backup/grandora-data-$(date +%F).tar.gz -C /data .
```

Place an HTTPS reverse proxy (Caddy, Nginx, Cloudflare Tunnel, or Cloud Load Balancer) in front of port `3000` with TLS certificates, forwarding standard `X-Forwarded-For` / `X-Forwarded-Proto` headers and SSE buffering disabled (`flush_interval -1` in Caddy or `proxy_buffering off;` on `/api/chat/stream` in Nginx).

---

## 3. Verification After Deployment

1. `GET https://your-domain/api/ready` -> `200` (`"ready": true`, `"schema_version": 7`, `"indexed_chunks": 45`).
2. `GET https://your-domain/api/does-not-exist` -> `404` JSON.
3. Confirm FastAPI port `8000` is **not** reachable directly from the public internet.
4. Test guest registration, email confirmation, inquiry submission + claiming, and admin `/admin` sign-in.

---

## 4. Short Owner Cutover Checklist & Blockers vs. Optional Improvements

### Essential Cutover Sequence (In Order)
1. Approve and push the final documentation commit to `origin/main` ([FINAL_GITHUB_RELEASE_MANIFEST.md](../reports/development/FINAL_GITHUB_RELEASE_MANIFEST.md)).
2. Obtain written sign-off on [HOTEL_MANAGEMENT_APPROVAL.md](../management/HOTEL_MANAGEMENT_APPROVAL.md), remove `DRAFT` legal banners, and rebuild the vector index only if published rates/GST change.
3. On the target Linux host, configure production `.env` values (`ENVIRONMENT=production`, `DEBUG=false`, `REQUIRE_API_KEY=true`, fresh `SECRET_KEY`/`API_KEY`, HTTPS `CORS_ORIGINS`, `TRUST_PROXY=true`) and add the production HTTPS domain (`/auth/callback`, `/auth/confirm`, `/reset-password`) to Supabase Auth URLs.
4. Run `docker compose --env-file ./frontend/.env up -d --build`, enable Caddy/Nginx TLS in front of `:3000`, verify `/api/ready`, and schedule daily off-host backups of `grandora_data` and `grandora_vector_store`.
5. Complete remaining live UAT checks (`UAT-G6` wrong-current-password, `UAT-G7` email change, `UAT-A5` redesigned Step 4B email check), then remove `<UAT_GUEST_ACCOUNT_1>` so only operational accounts remain.

### Optional Post-Launch Improvements (Non-Blocking)
- Rotate or remove unused optional `GROK_API_KEY`.
- Upgrade Supabase plan if HIBP leaked-password protection is required server-side.
- Execute optional assistive screen-reader pass (`NVDA`/`VoiceOver`, `UAT-R6`).
- Decide whether to run isolated `git-filter-repo` history sanitization on pre-`55ef8af` non-secret docs diffs.
