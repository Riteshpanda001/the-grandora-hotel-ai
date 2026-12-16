#!/usr/bin/env python3
"""
Secure Server-Side Administrator Provisioning CLI for The Grandora Hotel.

SECURITY NOTICE:
This administrative tool must only be executed by authorized system administrators
directly on the backend server or secure CI/CD pipeline using confidential
backend environment variables (SUPABASE_URL and SUPABASE_SECRET_KEY).

Supports modern Supabase Secret API keys (`SUPABASE_SECRET_KEY=sb_secret_...`)
without requiring the legacy `service_role` JWT key (optional legacy fallback retained).
NEVER expose this script or privileged keys to the browser or public endpoints.

PowerShell Usage (read from backend/.env automatically):
  python backend/scripts/manage_admin.py create --email admin@example.com --name "Hotel Admin"
  python backend/scripts/manage_admin.py promote guest@example.com
  python backend/scripts/manage_admin.py demote admin@example.com
  python backend/scripts/manage_admin.py list
"""

import argparse
import getpass
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.config import get_settings
from app.core.logging_config import SensitiveDataFilter

_PLACEHOLDER_MARKERS = (
    "your-project-id",
    "your-project-ref",
    "your-supabase-secret-key",
    "your-supabase-service-role-key",
    "your-service-role-key",
)


def is_legacy_service_role_jwt(key: str) -> bool:
    """Returns True only for legacy HS256/JWT service_role keys (`eyJ...`)."""
    cleaned = key.strip()
    return cleaned.startswith("eyJ") and cleaned.count(".") == 2


def get_admin_headers(admin_key: str) -> Dict[str, str]:
    """
    Constructs Supabase Auth Admin API headers.

    - Modern secret API keys (`sb_secret_...`): pass via `apikey` only (never Bearer JWT).
    - Legacy `service_role` JWTs: pass both `apikey` and `Authorization: Bearer <jwt>`.
    """
    cleaned = admin_key.strip()
    headers = {
        "apikey": cleaned,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if is_legacy_service_role_jwt(cleaned):
        headers["Authorization"] = f"Bearer {cleaned}"
    return headers


def resolve_admin_credentials() -> Tuple[str, str]:
    """
    Resolves Supabase URL and privileged backend secret key exclusively from
    backend environment variables / backend/.env.
    """
    settings = get_settings()
    supabase_url = (os.environ.get("SUPABASE_URL") or settings.SUPABASE_URL or "").strip().rstrip("/")
    admin_key = (
        os.environ.get("SUPABASE_SECRET_KEY")
        or settings.SUPABASE_SECRET_KEY
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or settings.SUPABASE_SERVICE_ROLE_KEY
        or ""
    ).strip()
    return supabase_url, admin_key


def _is_placeholder_or_missing(value: str) -> bool:
    lowered = value.strip().lower()
    if not lowered:
        return True
    return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def _sanitize_error_detail(response: httpx.Response) -> str:
    try:
        payload = response.json()
        if isinstance(payload, dict):
            msg = payload.get("msg") or payload.get("message") or payload.get("error_description") or payload.get("error")
            if msg:
                return SensitiveDataFilter.sanitize(str(msg))
    except Exception:
        pass
    return SensitiveDataFilter.sanitize(response.text[:300])


def list_all_users(
    supabase_url: str,
    admin_key: str,
    http_client: Optional[httpx.Client] = None,
) -> List[Dict[str, Any]]:
    """Fetches all Supabase Auth users across paginated admin API results."""
    headers = get_admin_headers(admin_key)
    base_url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users"
    collected: List[Dict[str, Any]] = []
    page = 1
    per_page = 100

    owns_client = http_client is None
    client = http_client or httpx.Client(timeout=15.0)
    try:
        while True:
            resp = client.get(base_url, headers=headers, params={"page": page, "per_page": per_page})
            if resp.status_code >= 400:
                detail = _sanitize_error_detail(resp)
                raise RuntimeError(f"Supabase Admin API returned HTTP {resp.status_code}: {detail}")

            data = resp.json()
            users = data.get("users", []) if isinstance(data, dict) else (data if isinstance(data, list) else [])
            collected.extend(users)

            if len(users) < per_page:
                break
            page += 1
        return collected
    finally:
        if owns_client:
            client.close()


def find_user_by_email_or_id(
    supabase_url: str,
    admin_key: str,
    identifier: str,
    http_client: Optional[httpx.Client] = None,
) -> Optional[Dict[str, Any]]:
    """Looks up a Supabase Auth user by exact UUID or case-insensitive email."""
    clean_raw = identifier.strip()
    clean_lower = clean_raw.lower()
    try:
        users = list_all_users(supabase_url, admin_key, http_client=http_client)
        for user in users:
            if str(user.get("id", "")).strip() == clean_raw or str(user.get("email", "")).strip().lower() == clean_lower:
                return user
        return None
    except Exception as exc:
        print(f"Error looking up user in Supabase Auth: {SensitiveDataFilter.sanitize(str(exc))}")
        return None


def update_user_role(
    supabase_url: str,
    admin_key: str,
    user_id: str,
    new_role: str,
    existing_app_metadata: Optional[Dict[str, Any]] = None,
    http_client: Optional[httpx.Client] = None,
) -> bool:
    """Updates trusted `app_metadata.role` via Supabase Auth Admin API."""
    if new_role not in {"admin", "guest"}:
        raise ValueError("Role must be either 'admin' or 'guest'.")

    merged_metadata = dict(existing_app_metadata or {})
    merged_metadata["role"] = new_role

    url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}"
    headers = get_admin_headers(admin_key)

    owns_client = http_client is None
    client = http_client or httpx.Client(timeout=15.0)
    try:
        resp = client.put(url, headers=headers, json={"app_metadata": merged_metadata})
        if resp.status_code in (200, 204):
            return True
        print(f"Failed to update user role: HTTP {resp.status_code} - {_sanitize_error_detail(resp)}")
        return False
    except Exception as exc:
        print(f"Error executing role update: {SensitiveDataFilter.sanitize(str(exc))}")
        return False
    finally:
        if owns_client:
            client.close()


def validate_admin_password(password: str) -> Optional[str]:
    """Enforces Supabase password policy (8+ chars: lowercase, uppercase, digit, symbol)."""
    if not password or len(password) < 8:
        return "Administrator password must be at least 8 characters long."
    if len(password) > 72:
        return "Administrator password must be 72 characters or fewer."
    if not any(c.islower() for c in password):
        return "Administrator password must include at least one lowercase letter."
    if not any(c.isupper() for c in password):
        return "Administrator password must include at least one uppercase letter."
    if not any(c.isdigit() for c in password):
        return "Administrator password must include at least one number."
    if not any(not c.isalnum() and not c.isspace() for c in password):
        return "Administrator password must include at least one symbol."
    return None


def create_admin_user(
    supabase_url: str,
    admin_key: str,
    email: str,
    password: str,
    name: str,
    http_client: Optional[httpx.Client] = None,
) -> bool:
    """Creates a pre-verified administrator with trusted `app_metadata.role='admin'`."""
    pwd_error = validate_admin_password(password)
    if pwd_error:
        print(f"[FAILED] {pwd_error}")
        return False

    url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users"
    headers = get_admin_headers(admin_key)
    payload = {
        "email": email.strip(),
        "password": password,
        "email_confirm": True,
        "user_metadata": {
            "full_name": name.strip(),
        },
        "app_metadata": {
            "role": "admin",
            "provider": "email",
        },
    }

    owns_client = http_client is None
    client = http_client or httpx.Client(timeout=15.0)
    try:
        resp = client.post(url, headers=headers, json=payload)
        if resp.status_code in (200, 201):
            data = resp.json()
            user_obj = data.get("user", data) if isinstance(data, dict) else {}
            print(f"[SUCCESS] Administrator created: ID={user_obj.get('id')} Email={email.strip()} Role=admin")
            return True
        print(f"Failed to create admin user: HTTP {resp.status_code} - {_sanitize_error_detail(resp)}")
        return False
    except Exception as exc:
        print(f"Error creating admin user: {SensitiveDataFilter.sanitize(str(exc))}")
        return False
    finally:
        if owns_client:
            client.close()


def list_users(
    supabase_url: str,
    admin_key: str,
    http_client: Optional[httpx.Client] = None,
) -> None:
    """Lists existing users and their authoritative `app_metadata.role`."""
    try:
        users = list_all_users(supabase_url, admin_key, http_client=http_client)
        print("\n=== The Grandora Hotel Users & Authoritative Roles ===")
        print(f"{'ID':<38} {'EMAIL':<32} {'ROLE (app_metadata)':<20}")
        print("-" * 92)
        for u in users:
            role = (u.get("app_metadata") or {}).get("role", "guest (default)")
            email = u.get("email", "no email")
            print(f"{str(u.get('id', '')):<38} {str(email):<32} {str(role):<20}")
        print("-" * 92)
    except Exception as exc:
        print(f"Failed to list users: {SensitiveDataFilter.sanitize(str(exc))}")


def _prompt_secure_password() -> str:
    env_pw = os.environ.get("GRANDORA_ADMIN_PASSWORD", "")
    if env_pw:
        return env_pw
    pw = getpass.getpass("Enter administrator password (minimum 8 characters): ")
    confirm = getpass.getpass("Confirm administrator password: ")
    if pw != confirm:
        print("[FAILED] Passwords do not match.")
        sys.exit(1)
    return pw


def main() -> None:
    parser = argparse.ArgumentParser(description="Grandora Hotel Supabase Admin Management CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    promote_parser = subparsers.add_parser("promote", help="Promote a user to Administrator (sets app_metadata.role='admin')")
    promote_parser.add_argument("identifier", help="User UUID or Email address")

    demote_parser = subparsers.add_parser("demote", help="Remove Administrator privileges (sets app_metadata.role='guest')")
    demote_parser.add_argument("identifier", help="User UUID or Email address")

    create_parser = subparsers.add_parser("create", help="Create a pre-verified Administrator user")
    create_parser.add_argument("--email", required=True, help="Admin Email")
    create_parser.add_argument("--password", default="", help="Optional Admin Password (prompts securely if omitted)")
    create_parser.add_argument("--name", default="Grandora Administrator", help="Full Name")

    subparsers.add_parser("list", help="List all users and their authoritative app_metadata roles")

    args = parser.parse_args()
    supabase_url, admin_key = resolve_admin_credentials()

    if _is_placeholder_or_missing(supabase_url) or _is_placeholder_or_missing(admin_key):
        print("\n[ERROR] SUPABASE_URL and SUPABASE_SECRET_KEY must be configured in backend/.env.")
        print(f"Current SUPABASE_URL: {supabase_url or '(empty)'}")
        print("Add the following to backend/.env (never expose SUPABASE_SECRET_KEY in frontend):")
        print("SUPABASE_URL=https://<your-project-ref>.supabase.co")
        print("SUPABASE_SECRET_KEY=sb_secret_<your-supabase-secret-key>\n")
        sys.exit(1)

    if args.command == "promote":
        user = find_user_by_email_or_id(supabase_url, admin_key, args.identifier)
        if not user:
            print(f"[FAILED] User '{args.identifier}' was not found in Supabase Auth.")
            sys.exit(1)
        ok = update_user_role(
            supabase_url,
            admin_key,
            user["id"],
            "admin",
            existing_app_metadata=user.get("app_metadata"),
        )
        if ok:
            print(f"[SUCCESS] User '{user.get('email')}' (ID: {user['id']}) granted authoritative 'admin' role.")
            print("Note: The user must refresh their session or sign out and sign in again to receive updated role claims.")
        else:
            print(f"[FAILED] Could not promote user '{args.identifier}'.")
            sys.exit(1)

    elif args.command == "demote":
        user = find_user_by_email_or_id(supabase_url, admin_key, args.identifier)
        if not user:
            print(f"[FAILED] User '{args.identifier}' was not found in Supabase Auth.")
            sys.exit(1)
        ok = update_user_role(
            supabase_url,
            admin_key,
            user["id"],
            "guest",
            existing_app_metadata=user.get("app_metadata"),
        )
        if ok:
            print(f"[SUCCESS] User '{user.get('email')}' (ID: {user['id']}) demoted to 'guest' role.")
            print("Note: The user must refresh their session or sign out and sign in again for the downgrade to take effect immediately.")
        else:
            print(f"[FAILED] Could not demote user '{args.identifier}'.")
            sys.exit(1)

    elif args.command == "create":
        password = args.password if args.password else _prompt_secure_password()
        ok = create_admin_user(supabase_url, admin_key, args.email, password, args.name)
        if not ok:
            sys.exit(1)

    elif args.command == "list":
        list_users(supabase_url, admin_key)


if __name__ == "__main__":
    main()
