"""
Database restore tool.

Restores data/aipulse.db from a specified backup file using SQLite's online backup API.
Requires interactive confirmation (or --yes).
Refuses to run if the API server or pipeline is active (checked via file locks).

Usage:
  python -m app.tools.restore data/backups/aipulse-20261003-1430.db
  python -m app.tools.restore data/backups/aipulse-20261003-1430.db --yes
"""
from __future__ import annotations

import argparse
import logging
import os
import sqlite3
import sys
from pathlib import Path

from app.config import settings
from app.locks import ProcessFileLock

logger = logging.getLogger(__name__)


def is_service_running(target_db_path: str | Path | None = None) -> tuple[bool, str]:
    """
    Check whether the API server or pipeline process is currently running.
    Returns (is_running, reason).
    """
    dest_path = Path(target_db_path or settings.db_path)
    base_dir = dest_path.parent if dest_path.name != ":memory:" else Path("data")

    # 1. Check API lock
    api_lock = ProcessFileLock(str(base_dir / "api.lock"))
    if not api_lock.acquire():
        return True, f"API server is currently running ({base_dir / 'api.lock'} is held)."
    api_lock.release()

    # 2. Check Pipeline lock
    pipeline_lock = ProcessFileLock(str(base_dir / "pipeline.lock"))
    if not pipeline_lock.acquire():
        return True, f"Pipeline is currently running ({base_dir / 'pipeline.lock'} is held)."
    pipeline_lock.release()

    return False, ""


def restore_backup(
    backup_file: str | Path,
    target_db_path: str | None = None,
    assume_yes: bool = False,
) -> None:
    src_path = Path(backup_file)
    if not src_path.exists():
        raise FileNotFoundError(f"Backup file not found: {src_path}")

    dest_path = Path(target_db_path or settings.db_path)

    # Safety check: refuse if API server or pipeline is active
    running, reason = is_service_running(dest_path)
    if running:
        raise RuntimeError(f"Cannot restore while service is running: {reason}")

    # Interactive confirmation prompt
    if not assume_yes:
        print(f"WARNING: Restoring will overwrite the current database at {dest_path}")
        print(f"Source backup: {src_path} ({src_path.stat().st_size:,} bytes)")
        confirm = input("Are you sure you want to proceed with restore? [y/N]: ").strip().lower()
        if confirm not in ("y", "yes"):
            print("Restore aborted by user.")
            return

    # Acquire exclusive lock during restore
    api_lock = ProcessFileLock(str(dest_path.parent / "api.lock"))
    if not api_lock.acquire():
        raise RuntimeError("Could not acquire exclusive lock for restore.")

    try:
        dest_path.parent.mkdir(parents=True, exist_ok=True)

        # Restore using SQLite online backup API
        src_conn = sqlite3.connect(str(src_path))
        dst_conn = sqlite3.connect(str(dest_path))
        try:
            # Overwrite destination safely
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        # Clean any WAL/SHM leftover files so destination is clean
        wal_file = dest_path.with_name(dest_path.name + "-wal")
        shm_file = dest_path.with_name(dest_path.name + "-shm")
        if wal_file.exists():
            wal_file.unlink(missing_ok=True)
        if shm_file.exists():
            shm_file.unlink(missing_ok=True)

        print(f"Success: Database restored to {dest_path} from {src_path}")
        logger.info("database_restored target=%s source=%s", dest_path, src_path)
    finally:
        api_lock.release()


def main() -> None:
    parser = argparse.ArgumentParser(description="Restore SQLite database from backup")
    parser.add_argument("backup_file", type=str, help="Path to the backup database file")
    parser.add_argument("--db-path", type=str, default=None, help="Target database path (defaults to settings.db_path)")
    parser.add_argument("-y", "--yes", action="store_true", help="Bypass confirmation prompt")
    args = parser.parse_args()

    try:
        restore_backup(args.backup_file, target_db_path=args.db_path, assume_yes=args.yes)
        sys.exit(0)
    except Exception as exc:
        print(f"Restore failed: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
