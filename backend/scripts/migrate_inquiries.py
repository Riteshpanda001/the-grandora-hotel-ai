#!/usr/bin/env python3
"""
Inquiry Storage Migration & Backup Management Tool for The Grandora Hotel.

Provides:
- Safe, non-destructive migration from inquiries.json to SQLite (`grandora.db`).
- Timestamped backups before migration.
- Validated JSON record loading using context managers (never overwrites existing records).
- Reversible rollback/export from SQLite back to JSON.
- Verification and integrity audit of record counts.

Usage:
  python backend/scripts/migrate_inquiries.py status
  python backend/scripts/migrate_inquiries.py backup
  python backend/scripts/migrate_inquiries.py migrate
  python backend/scripts/migrate_inquiries.py rollback
"""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.db.database import get_database_manager
from app.db.inquiry_repo import InquiryRepository, get_inquiry_repository


def load_validated_json_inquiries(json_path: Path) -> List[Dict[str, Any]]:
    """Safely opens, parses, and validates legacy JSON inquiry records using a context manager."""
    if not json_path.exists():
        return []
    with open(json_path, "r", encoding="utf-8") as fh:
        raw = json.load(fh)
    if not isinstance(raw, list):
        raise ValueError(f"Expected a JSON array of inquiry records in '{json_path}'.")

    validated: List[Dict[str, Any]] = []
    for item in raw:
        clean = InquiryRepository._validate_imported_record(item)
        if clean is not None:
            validated.append(clean)
    return validated


def main() -> None:
    parser = argparse.ArgumentParser(description="Grandora Hotel Inquiry Migration & Backup Tool")
    subparsers = parser.add_subparsers(dest="command", required=True)

    subparsers.add_parser("status", help="Show SQLite vs JSON storage status")
    subparsers.add_parser("backup", help="Create a timestamped JSON snapshot of inquiries")
    subparsers.add_parser("db-backup", help="Create an atomic SQLite binary backup")
    restore_p = subparsers.add_parser("db-restore", help="Restore SQLite database from backup file")
    restore_p.add_argument("backup_path", help="Path to SQLite backup file")
    subparsers.add_parser("migrate", help="Migrate inquiries.json to SQLite with automated backup")
    subparsers.add_parser("rollback", help="Export SQLite records back to inquiries.json (Reversible Migration)")

    args = parser.parse_args()
    db = get_database_manager()
    repo = get_inquiry_repository()

    if args.command == "status":
        db_count = len(repo.list_all(limit=10000))
        json_count = 0
        if repo.json_path.exists():
            try:
                json_count = len(load_validated_json_inquiries(repo.json_path))
            except (json.JSONDecodeError, ValueError) as exc:
                print(f"[WARNING] Legacy JSON file '{repo.json_path}' is invalid: {exc}")

        print("\n=== Grandora Hotel Inquiry Storage Status ===")
        print(f"SQLite DB Path:   {repo.db_path} (Schema v{db.get_schema_version()}, Records: {db_count})")
        print(f"JSON File Path:   {repo.json_path} (Valid Records: {json_count})")
        print("=============================================\n")

    elif args.command == "backup":
        backup_path = repo.create_json_backup()
        if backup_path:
            print(f"[SUCCESS] Inquiries backed up to: {backup_path}")
        else:
            print("[INFO] Could not create JSON backup.")

    elif args.command == "db-backup":
        backup_path = db.create_backup()
        print(f"[SUCCESS] Atomic SQLite database backup created at: {backup_path}")

    elif args.command == "db-restore":
        db.restore_from_backup(Path(args.backup_path))
        print(f"[SUCCESS] Database restored cleanly from: {args.backup_path}")

    elif args.command == "migrate":
        try:
            records = load_validated_json_inquiries(repo.json_path)
        except (json.JSONDecodeError, ValueError) as exc:
            print(f"[FAILED] Migration aborted — invalid JSON input: {exc}")
            sys.exit(1)

        if not records:
            print("[INFO] No valid JSON inquiry records found to migrate. Existing SQLite records untouched.")
            return

        print("[1/2] Creating backup of existing SQLite inquiries...")
        backup_path = repo.create_json_backup()
        if backup_path:
            print(f"      Backup created at: {backup_path}")

        print(f"[2/2] Migrating {len(records)} validated records into SQLite database...")
        migrated = repo.migrate_from_json(json_records=records)
        print(f"[SUCCESS] Migration completed: {migrated} new records inserted cleanly (duplicates/existing preserved).")

    elif args.command == "rollback":
        print("[1/1] Exporting all SQLite inquiries back into inquiries.json...")
        exported = repo.export_to_json()
        print(f"[SUCCESS] Reversible export completed: {exported} records written to {repo.json_path}")


if __name__ == "__main__":
    main()
