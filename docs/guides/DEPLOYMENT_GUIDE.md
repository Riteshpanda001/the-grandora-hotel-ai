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

## 4. Shortest Single-Host Docker VPS Checklist, Credentials & Readiness Split

### Shortest Deployment Checklist (Single-Host Docker VPS + HTTPS + Persistent Storage)
1. Provision an Ubuntu Linux VPS with **Docker Engine**, **Docker Compose v2**, and **Caddy** (pointing DNS `A`/`AAAA` to server).
2. Create fresh production `backend/.env` & `frontend/.env` (`ENVIRONMENT=production`, `DEBUG=false`, `REQUIRE_API_KEY=true`, fresh `SECRET_KEY`/`API_KEY`, explicit HTTPS `CORS_ORIGINS`, `TRUST_PROXY=true`) and remove or rotate `GROK_API_KEY`.
3. Add the production HTTPS origin (`/auth/callback`, `/auth/confirm`, `/reset-password`) in Supabase Dashboard and confirm written approval on [HOTEL_MANAGEMENT_APPROVAL.md](../management/HOTEL_MANAGEMENT_APPROVAL.md).
4. Run `docker compose --env-file ./frontend/.env up -d --build`, enable Caddy reverse proxy (`flush_interval -1`) to `127.0.0.1:3000`, verify `https://<domain>/api/ready`, and schedule daily host cron backups of `grandora_data` & `grandora_vector_store`.
5. Complete remaining live UAT (`UAT-G6` wrong-current-password, `UAT-G7` email change, `UAT-A5` Step 4B templates) and delete `<UAT_GUEST_ACCOUNT_1>`.

### Pre-Deployment Credential Rotation & Removal Checklist
- **`GROK_API_KEY` (Remove or Rotate):** Currently populated in local `backend/.env` and previously returned `HTTP 400`; remove if unused or rotate before cutover.
- **`SECRET_KEY` & `API_KEY`/`INTERNAL_API_KEY`:** Already rotated from legacy defaults locally; always generate fresh host-unique random keys on the production server.
- **`GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `SMTP_PASSWORD`:** Isolate host-specific credentials in the server `.env` / secret store (legacy Gmail App Password from `05f74ff` was previously revoked).

### Portfolio / Staging vs. Public Hotel Production Readiness
- **Portfolio / Private Staging (`READY`):** Verified clean source repo (`0` tracked `.env`/DB), `212/212` automated tests (`128` pytest + `84` Vitest across `14` files), `97/97` RAG eval, `0` CVEs (`pip-audit` + `npm audit`), live Guest Stage A & self-signup/verification, mandatory verified-email inquiry enforcement (`401`/`403` + draft preservation), and [render.yaml](../../render.yaml) Render free-tier blueprint (`$PORT` dynamic binding + `BACKEND_HOST`/`BACKEND_HOSTPORT` URL normalization).
- **Public Hotel Production (`NO-GO` Until Cutover):** Requires Docker host verification (`BLOCKED` locally), live HTTPS proxy + fresh prod secrets/Supabase URLs, written hotel management approval (`DRAFT` removal), off-host backup cron, and final UAT cleanup.

---

## 5. Render Free-Tier Portfolio Deployment Notes ([render.yaml](../../render.yaml))

1. **Services & Memory Compatibility:** Uses two free-tier web services (`grandora-backend` Python `uvicorn` binding `--port $PORT`, `healthCheckPath: /api/ready`; `grandora-frontend` Node Express gateway binding `PORT`, `healthCheckPath: /api/health`). `FastLocalEmbedding` (`384`D pure Python) + `grandora-backend` fits comfortably within Render free-tier `512 MB` RAM without `requirements-ml.txt`.
2. **Automatic Vector Index Initialization:** On empty startup (`vector_store.count() == 0`), `backend/app/main.py` automatically ingests `backend/knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf` (`45` chunks).
3. **Free-Tier Limitations (Portfolio/Demo Only):**
   - **Ephemeral Filesystem:** Render free web services do not retain SQLite `grandora.db` across redeploys or restarts — use isolated demo accounts and temporary demo data only (never production guest bookings).
   - **Cold Sleep Latency:** Free services spin down after `15` minutes of inactivity (`~30–60s` cold start).
   - **SMTP & Redirect Setup:** Leave `SMTP_*` unset for safe demo mode (or configure a dedicated demo mailbox); add `https://<frontend>.onrender.com/auth/callback`, `/auth/confirm`, and `/reset-password` to Supabase Auth redirect allowlists and set `CORS_ORIGINS`, `API_KEY`/`INTERNAL_API_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, and `GEMINI_API_KEY` cleanly in the Render Dashboard.
