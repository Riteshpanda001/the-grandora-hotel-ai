# Backup & Recovery Guide — The Grandora Hotel

## 1. Persistent Data Assets

| Asset | Default Path | Contents | Backup Method |
| :--- | :--- | :--- | :--- |
| **SQLite Operational Database** | `backend/data/grandora.db` | Inquiries, chat sessions/messages, feedback, audit logs, notification dispatches (`v7`), schema migrations | `DatabaseManager.create_backup()` (SQLite Online Backup API) |
| **RAG Vector Store** | `backend/vector_store/` | Normalized `384`D TF-IDF embeddings (`45` chunks), metadata, `store_info.json` | Rebuildable via `rebuild_vector_store.py` or Admin Knowledge Console **Rebuild** |
| **Authoritative Hotel PDF** | `backend/knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf` | Source property knowledge compendium (v4.0) | File backup / Git-tracked asset |

*(All `backend/data/`, `*.db*`, `*.bak*`, and `.env` files are excluded from Git and Docker build contexts.)*

---

## 2. Creating an Atomic Backup (Safe While Running)

Run from the project root in PowerShell:

```powershell
python -c "import sys; sys.path.insert(0, 'backend'); from app.db.database import DatabaseManager; db = DatabaseManager(); bak = db.create_backup(); print('Backup:', bak); print('Schema validated:', db._validate_backup_database(bak))"
```

Under Docker Compose:

```powershell
docker compose exec backend python -c "from app.db.database import DatabaseManager; db = DatabaseManager(); print(db.create_backup())"
```

---

## 3. Validated Database Restoration (CLI-Only)

Database restoration is intentionally restricted to CLI/maintenance operations (`AdminDashboard` never restores or deletes DB files):

- Automatically acquires `_write_lock`, drains active readers (`_active_readers == 0`), validates SQLite `PRAGMA integrity_check`, required core tables (`REQUIRED_GRANDORA_TABLES`), `PRAGMA foreign_key_check == 0`, and schema compatibility (`1..7`), creates a `grandora.db.pre_restore.<timestamp>` safety snapshot first, checkpoints/cleans `-wal`/`-shm` sidecars, and automatically reverts if restoration fails.

```powershell
python -c "import sys; from pathlib import Path; sys.path.insert(0, 'backend'); from app.db.database import DatabaseManager; db = DatabaseManager(); db.restore_from_backup(Path('backend/data/backups/<BACKUP_FILENAME>')); print('Restored schema:', db.get_schema_version())"
```

---

## 4. Vector Store Rebuild & Verification

```powershell
python backend/scripts/rebuild_vector_store.py
```

Verify database health directly:

```powershell
python -c "import sqlite3; c=sqlite3.connect('backend/data/grandora.db'); print('integrity:', c.execute('PRAGMA integrity_check').fetchone()[0]); print('fk_violations:', len(c.execute('PRAGMA foreign_key_check').fetchall())); print('schema:', c.execute('SELECT MAX(version) FROM schema_migrations').fetchone()[0])"
```
