# Production Deployment Guide — The Grandora Hotel

> **IMPORTANT:** Do **not** deploy publicly until all prerequisites in [FINAL_PROJECT_AUDIT_REPORT.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/reports/audit/FINAL_PROJECT_AUDIT_REPORT.md) (including Supabase project SSL `HTTP 200`, Dashboard redirect URLs, Admin account creation, and [HOTEL_MANAGEMENT_APPROVAL.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/management/HOTEL_MANAGEMENT_APPROVAL.md)) are completed.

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
     - `LLM_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-flash-latest`
     - Optional `SMTP_*` keys for live inquiry acknowledgements & status notifications (see [EMAIL_SETUP_GUIDE.md](file:///d:/PROJECTS/The%20Grandora%20Hotel/docs/guides/EMAIL_SETUP_GUIDE.md))
   - **`frontend/.env`**:
     - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` ONLY (client-safe build vars)
     - `INTERNAL_API_KEY` matching backend `API_KEY` (server-side only; never `VITE_` prefixed)
     - `TRUST_PROXY=true` when behind Nginx/Cloudflare/ALB TLS termination
3. **Provision Administrator Account:** Run `python backend/scripts/manage_admin.py create --email <ADMIN_EMAIL> --name "<NAME>"` after approval.

---

## 2. Docker Compose Deployment (Private Backend Network)

`docker-compose.yml` exposes only the Express Gateway (`:3000`) publicly while keeping FastAPI (`backend`) internal (`expose: ["8000"]`) with persistent named volumes `grandora_data` and `grandora_vector_store`.

```bash
# Build & start passing frontend/.env so Vite bakes client-safe VITE_SUPABASE_* values at build time
docker compose --env-file ./frontend/.env up -d --build

# Monitor service readiness
curl -fsS http://127.0.0.1:3000/api/ready
```

Place an HTTPS reverse proxy (Nginx, Caddy, Cloudflare Tunnel, or Cloud Load Balancer) in front of port `3000` with TLS certificates, forwarding standard `X-Forwarded-For` / `X-Forwarded-Proto` headers and SSE buffering disabled (`proxy_buffering off;` on `/api/chat/stream`).

---

## 3. Verification After Deployment

1. `GET https://your-domain/api/ready` -> `200` (`"ready": true`, `"schema_version": 7`, `"indexed_chunks": 45`).
2. `GET https://your-domain/api/does-not-exist` -> `404` JSON.
3. Confirm FastAPI port `8000` is **not** reachable directly from the public internet.
4. Test guest registration, email confirmation, inquiry submission + claiming, and admin `/admin` sign-in.
