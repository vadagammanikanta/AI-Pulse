"""
Database backup tool.

Creates a consistent snapshot of data/aipulse.db using SQLite's online backup API.
Safely works in WAL mode. Keeps the last 7 daily backups and removes older ones.

Usage:
  python -m app.tools.backup
"""
from __future__ import annotations

import argparse
import logging
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

from app.config import settings

logger = logging.getLogger(__name__)


def rotate_backups(backup_dir: Path, keep_days: int = 7) -> list[Path]:
    """
    Keep the most recent backup for each of the last `keep_days` days.
    Delete older backup files.
    """
    if not backup_dir.exists():
        return []

    backups = sorted(backup_dir.glob("aipulse-*.db"), key=lambda p: p.name, reverse=True)
    if not backups:
        return []

    # Group by date prefix (YYYYMMDD)
    by_day: dict[str, list[Path]] = {}
    for b in backups:
        name = b.stem  # e.g. aipulse-20261003-1430
        parts = name.split("-")
        day_key = parts[1] if len(parts) >= 2 else "unknown"
        by_day.setdefault(day_key, []).append(b)

    kept: list[Path] = []
    removed: list[Path] = []

    sorted_days = sorted(by_day.keys(), reverse=True)
    keep_days_keys = set(sorted_days[:keep_days])

    for day, files in by_day.items():
        if day in keep_days_keys:
            # Keep the newest file for this day
            kept.append(files[0])
            # Remove any other intraday backups for this day beyond the newest
            for extra in files[1:]:
                removed.append(extra)
        else:
            # Older day: remove all
            for old_file in files:
                removed.append(old_file)

    for r in removed:
        try:
            r.unlink(missing_ok=True)
            logger.info("backup_deleted path=%s", r)
        except Exception as exc:
            logger.warning("backup_delete_failed path=%s err=%s", r, exc)

    return kept


def run_backup(
    db_path: str | None = None,
    backup_dir: str | None = None,
) -> Path:
    source_path = Path(db_path or settings.db_path)
    if not source_path.exists():
        raise FileNotFoundError(f"Database not found at {source_path}")

    b_dir = Path(backup_dir or "data/backups")
    b_dir.mkdir(parents=True, exist_ok=True)

    now_str = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    dest_path = b_dir / f"aipulse-{now_str}.db"

    # SQLite Online Backup API (WAL-mode consistent)
    src_conn = sqlite3.connect(str(source_path))
    dst_conn = sqlite3.connect(str(dest_path))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()

    # Integrity verification on the completed snapshot
    chk_conn = sqlite3.connect(str(dest_path))
    try:
        cur = chk_conn.cursor()
        res = cur.execute("PRAGMA integrity_check").fetchone()
        if not res or res[0] != "ok":
            dest_path.unlink(missing_ok=True)
            raise RuntimeError(f"Backup integrity check failed: {res}")
        logger.info("backup_integrity_check_passed path=%s result=%s", dest_path, res[0])
        print(f"Integrity check: {res[0]}")
    finally:
        chk_conn.close()

    size_bytes = dest_path.stat().st_size
    print(f"Backup created successfully: {dest_path} ({size_bytes:,} bytes)")
    logger.info("backup_created path=%s size_bytes=%d", dest_path, size_bytes)

    kept = rotate_backups(b_dir, keep_days=7)
    print(f"Active backups retained ({len(kept)}): {[p.name for p in kept]}")
    return dest_path


SCHEDULE_HELP_TEXT = r"""
=== AI Pulse Windows Task Scheduler (schtasks) Setup ===

Run the following commands in an elevated PowerShell/CMD terminal to schedule jobs.
Each task includes run-after-missed-start configuration:

1. Database Backup (Daily at 02:00):
   schtasks /create /tn "AIPulse_Backup" /tr "powershell -WindowStyle Hidden -Command \"cd D:\PROJECTS\AI\ai-pulse\api; python -m app.tools.backup\"" /sc daily /st 02:00 /f

2. Ingestion & AI Pipeline (Every 6 hours):
   schtasks /create /tn "AIPulse_Pipeline" /tr "powershell -WindowStyle Hidden -Command \"cd D:\PROJECTS\AI\ai-pulse\api; python -m app.pipeline.run\"" /sc hourly /mo 6 /f

3. Daily Telegram Digest (Daily at 08:00):
   schtasks /create /tn "AIPulse_Digest" /tr "powershell -WindowStyle Hidden -Command \"cd D:\PROJECTS\AI\ai-pulse\api; python -m app.tools.send_digest\"" /sc daily /st 08:00 /f

To ensure all three tasks run immediately after a missed start (e.g. system was asleep or off):
   powershell -Command "$s = New-ScheduledTaskSettingsSet -StartWhenAvailable; 'AIPulse_Backup','AIPulse_Pipeline','AIPulse_Digest' | ForEach-Object { Set-ScheduledTask -TaskName $_ -Settings $s }"
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="Backup SQLite database using online backup API")
    parser.add_argument("--db-path", type=str, default=None, help="Path to source SQLite database")
    parser.add_argument("--backup-dir", type=str, default=None, help="Directory to store backups")
    parser.add_argument("--schedule-help", action="store_true", help="Print ready-to-run Windows Task Scheduler commands")
    args = parser.parse_args()

    if args.schedule_help:
        print(SCHEDULE_HELP_TEXT.strip())
        sys.exit(0)

    try:
        run_backup(db_path=args.db_path, backup_dir=args.backup_dir)
        sys.exit(0)
    except Exception as exc:
        print(f"Backup failed: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
