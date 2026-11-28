#!/usr/bin/env python3
"""
Inquiry Storage Migration & Backup Management Tool for The Grandora Hotel.

Provides:
- Safe, non-destructive migration from inquiries.json to SQLite (inquiries.db).
- Timestamped backups before migration.
- Reversible rollback/export from SQLite back to JSON.
- Verification and integrity audit of record counts.

Usage:
  python backend/scripts/migrate_inquiries.py status
  python backend/scripts/migrate_inquiries.py backup
  python backend/scripts/migrate_inquiries.py migrate
  python backend/scripts/migrate_inquiries.py rollback
"""

import sys
import argparse
from pathlib import Path

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.db.inquiry_repo import get_inquiry_repository


def main():
    parser = argparse.ArgumentParser(description="Grandora Hotel Inquiry Migration & Backup Tool")
    subparsers = parser.add_subparsers(dest="command", required=True)

    subparsers.add_parser("status", help="Show SQLite vs JSON storage status")
    subparsers.add_parser("backup", help="Create a timestamped backup of inquiries.json")
    subparsers.add_parser("migrate", help="Migrate inquiries.json to SQLite with automated backup")
    subparsers.add_parser("rollback", help="Export SQLite records back to inquiries.json (Reversible Migration)")

    args = parser.parse_args()
    repo = get_inquiry_repository()

    if args.command == "status":
        db_count = len(repo.list_all(limit=10000))
        json_exists = repo.json_path.exists()
        import json
        json_count = len(json.load(open(repo.json_path, encoding="utf-8"))) if json_exists else 0

        print("\n=== Grandora Hotel Inquiry Storage Status ===")
        print(f"SQLite DB Path:   {repo.db_path} (Records: {db_count})")
        print(f"JSON File Path:   {repo.json_path} (Records: {json_count})")
        print(f"Synchronized:     {'YES' if db_count == json_count else 'PENDING MIGRATION'}")
        print("=============================================\n")

    elif args.command == "backup":
        backup_path = repo.create_json_backup()
        if backup_path:
            print(f"[SUCCESS] Inquiries backed up to: {backup_path}")
        else:
            print("[INFO] No inquiries.json found to back up.")

    elif args.command == "migrate":
        print("[1/2] Creating backup of inquiries.json...")
        backup_path = repo.create_json_backup()
        if backup_path:
            print(f"      Backup created at: {backup_path}")

        print("[2/2] Migrating records into SQLite database...")
        migrated = repo.migrate_from_json()
        print(f"[SUCCESS] Migration completed: {migrated} records securely stored in SQLite.")

    elif args.command == "rollback":
        print("[1/1] Exporting all SQLite inquiries back into inquiries.json...")
        exported = repo.export_to_json()
        print(f"[SUCCESS] Reversible export completed: {exported} records written to {repo.json_path}")


if __name__ == "__main__":
    main()
