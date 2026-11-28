#!/usr/bin/env python3
"""
Secure Server-Side Administrator Provisioning CLI for The Grandora Hotel.

SECURITY NOTICE:
This administrative tool must only be executed by authorized system administrators
directly on the backend server or secure CI/CD pipeline using the confidential
Supabase Service Role Key.

NEVER expose this tool or the service role key to the browser or public API endpoints.
Public guest registration MUST NOT have access to administrative promotion.

Usage:
  python backend/scripts/manage_admin.py promote <email_or_user_id>
  python backend/scripts/manage_admin.py demote <email_or_user_id>
  python backend/scripts/manage_admin.py create --email <email> --password <password> [--name <name>]
  python backend/scripts/manage_admin.py list
"""

import sys
import os
import json
import argparse
import urllib.request
import urllib.error
from pathlib import Path
from typing import Optional, Dict, Any, List

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.config import get_settings


def get_admin_headers(service_role_key: str) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {service_role_key}",
        "apikey": service_role_key,
        "Content-Type": "application/json",
    }


def find_user_by_email_or_id(supabase_url: str, service_role_key: str, identifier: str) -> Optional[Dict[str, Any]]:
    """Look up a user by UUID or email using the Supabase Admin Users API."""
    url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users"
    headers = get_admin_headers(service_role_key)

    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            users = data.get("users", []) if isinstance(data, dict) else data
            clean_id = identifier.strip().lower()

            for u in users:
                if u.get("id") == identifier.strip() or str(u.get("email", "")).lower() == clean_id:
                    return u
            return None
    except urllib.error.HTTPError as e:
        error_msg = e.read().decode("utf-8")
        print(f"Error fetching users from Supabase Admin API: {e.code} - {error_msg}")
        return None
    except Exception as e:
        print(f"Connection error to Supabase: {e}")
        return None


def update_user_role(supabase_url: str, service_role_key: str, user_id: str, new_role: str) -> bool:
    """Updates user app_metadata with the authoritative role claim."""
    url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}"
    headers = get_admin_headers(service_role_key)
    payload = json.dumps({
        "app_metadata": {
            "role": new_role
        }
    }).encode("utf-8")

    req = urllib.request.Request(url, data=payload, headers=headers, method="PUT")
    try:
        with urllib.request.urlopen(req) as resp:
            if resp.status in [200, 204]:
                return True
            return False
    except urllib.error.HTTPError as e:
        print(f"Failed to update user role: {e.code} - {e.read().decode('utf-8')}")
        return False
    except Exception as e:
        print(f"Error executing role update: {e}")
        return False


def create_admin_user(supabase_url: str, service_role_key: str, email: str, password: str, name: str) -> bool:
    """Creates a new administrative user with app_metadata.role='admin'."""
    url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users"
    headers = get_admin_headers(service_role_key)
    payload = json.dumps({
        "email": email.strip(),
        "password": password,
        "email_confirm": True,
        "user_metadata": {
            "full_name": name.strip(),
        },
        "app_metadata": {
            "role": "admin",
            "provider": "email",
        }
    }).encode("utf-8")

    req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req) as resp:
            if resp.status in [200, 201]:
                data = json.loads(resp.read().decode("utf-8"))
                print(f"Administrator successfully created: ID={data.get('id')} Email={email}")
                return True
            return False
    except urllib.error.HTTPError as e:
        print(f"Failed to create admin user: {e.code} - {e.read().decode('utf-8')}")
        return False
    except Exception as e:
        print(f"Error creating admin user: {e}")
        return False


def list_users(supabase_url: str, service_role_key: str):
    """Lists existing users and their authoritative role."""
    url = f"{supabase_url.rstrip('/')}/auth/v1/admin/users"
    headers = get_admin_headers(service_role_key)
    req = urllib.request.Request(url, headers=headers, method="GET")

    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            users = data.get("users", []) if isinstance(data, dict) else data
            print("\n=== The Grandora Hotel Users & Authoritative Roles ===")
            print(f"{'ID':<38} {'EMAIL':<30} {'ROLE (app_metadata)':<20}")
            print("-" * 90)
            for u in users:
                role = (u.get("app_metadata") or {}).get("role", "guest (default)")
                email = u.get("email", "no email")
                print(f"{u.get('id'):<38} {email:<30} {role:<20}")
            print("-" * 90)
    except Exception as e:
        print(f"Failed to list users: {e}")


def main():
    settings = get_settings()
    supabase_url = os.environ.get("SUPABASE_URL") or settings.SUPABASE_URL
    service_role_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or settings.SUPABASE_SERVICE_ROLE_KEY

    parser = argparse.ArgumentParser(description="Grandora Hotel Supabase Admin Management CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    # promote
    promote_parser = subparsers.add_parser("promote", help="Promote a user to Administrator (sets app_metadata.role='admin')")
    promote_parser.add_argument("identifier", help="User UUID or Email address")

    # demote
    demote_parser = subparsers.add_parser("demote", help="Demote a user to Guest (sets app_metadata.role='guest')")
    demote_parser.add_argument("identifier", help="User UUID or Email address")

    # create
    create_parser = subparsers.add_parser("create", help="Create a pre-verified Administrator user")
    create_parser.add_argument("--email", required=True, help="Admin Email")
    create_parser.add_argument("--password", required=True, help="Admin Password")
    create_parser.add_argument("--name", default="Grandora Administrator", help="Full Name")

    # list
    subparsers.add_parser("list", help="List all users and their authoritative app_metadata roles")

    args = parser.parse_args()

    if not supabase_url or not service_role_key or "your-project-id" in supabase_url or "your-service-role-key" in service_role_key:
        print("\n[ERROR] SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured in backend/.env to manage live Supabase users.")
        print(f"Current SUPABASE_URL: {supabase_url or '(empty)'}")
        print("To configure, add the following to backend/.env:")
        print("SUPABASE_URL=\"https://<your-project-ref>.supabase.co\"")
        print("SUPABASE_SERVICE_ROLE_KEY=\"<your-service-role-key>\"")
        print("SUPABASE_JWT_SECRET=\"<your-jwt-secret>\"\n")
        sys.exit(1)

    if args.command == "promote":
        user = find_user_by_email_or_id(supabase_url, service_role_key, args.identifier)
        if not user:
            print(f"[FAILED] User '{args.identifier}' was not found in Supabase Auth.")
            sys.exit(1)
        ok = update_user_role(supabase_url, service_role_key, user["id"], "admin")
        if ok:
            print(f"[SUCCESS] User '{user.get('email')}' (ID: {user['id']}) has been granted authoritative 'admin' role.")
        else:
            print(f"[FAILED] Could not promote user '{args.identifier}'.")
            sys.exit(1)

    elif args.command == "demote":
        user = find_user_by_email_or_id(supabase_url, service_role_key, args.identifier)
        if not user:
            print(f"[FAILED] User '{args.identifier}' was not found in Supabase Auth.")
            sys.exit(1)
        ok = update_user_role(supabase_url, service_role_key, user["id"], "guest")
        if ok:
            print(f"[SUCCESS] User '{user.get('email')}' (ID: {user['id']}) has been set to 'guest' role.")
        else:
            print(f"[FAILED] Could not demote user '{args.identifier}'.")
            sys.exit(1)

    elif args.command == "create":
        ok = create_admin_user(supabase_url, service_role_key, args.email, args.password, args.name)
        if not ok:
            sys.exit(1)

    elif args.command == "list":
        list_users(supabase_url, service_role_key)


if __name__ == "__main__":
    main()
