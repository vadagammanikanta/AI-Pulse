"""
Tests for Phase 4 Part A: Reliability (Backups, Restore, Pipeline Watchdog, Status).
"""
from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
import aiosqlite
from httpx import AsyncClient, ASGITransport

from app.database import init_db
from app.locks import ProcessFileLock
from app.pipeline.watchdog import check_pipeline_watchdog
from app.tools.backup import rotate_backups, run_backup
from app.tools.restore import is_service_running, restore_backup


@pytest.mark.asyncio
async def test_backup_creates_consistent_snapshot_and_rotates(tmp_path: Path):
    db_file = tmp_path / "test.db"
    backup_dir = tmp_path / "backups"

    # Set up test database with WAL mode and some data
    conn = sqlite3.connect(str(db_file))
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)")
    conn.execute("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")
    conn.commit()
    conn.close()

    # Run backup
    backup_path = run_backup(db_path=str(db_file), backup_dir=str(backup_dir))
    assert backup_path.exists()
    assert backup_path.stat().st_size > 0

    # Verify backup content
    b_conn = sqlite3.connect(str(backup_path))
    rows = b_conn.execute("SELECT name FROM users ORDER BY id").fetchall()
    b_conn.close()
    assert [r[0] for r in rows] == ["Alice", "Bob"]

    # Test rotation: simulate 9 daily backups
    for i in range(1, 10):
        fake_file = backup_dir / f"aipulse-202610{i:02d}-1200.db"
        fake_file.write_text("test")

    kept = rotate_backups(backup_dir, keep_days=7)
    # Total kept should be at most 7 days
    assert len(kept) <= 7
    remaining_files = list(backup_dir.glob("aipulse-*.db"))
    assert len(remaining_files) == len(kept)


@pytest.mark.asyncio
async def test_restore_recovers_data(tmp_path: Path):
    db_file = tmp_path / "aipulse.db"
    backup_dir = tmp_path / "backups"

    conn = sqlite3.connect(str(db_file))
    conn.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, title TEXT)")
    conn.execute("INSERT INTO items (title) VALUES ('Original Item 1')")
    conn.commit()
    conn.close()

    # Back up
    backup_path = run_backup(db_path=str(db_file), backup_dir=str(backup_dir))

    # Mutate database
    conn = sqlite3.connect(str(db_file))
    conn.execute("INSERT INTO items (title) VALUES ('Accidental Deletion / New Unwanted Data')")
    conn.execute("DELETE FROM items WHERE id = 1")
    conn.commit()
    rows = conn.execute("SELECT title FROM items").fetchall()
    assert [r[0] for r in rows] == ["Accidental Deletion / New Unwanted Data"]
    conn.close()

    # Restore from backup
    restore_backup(backup_path, target_db_path=str(db_file), assume_yes=True)

    # Verify restored state matches original
    conn = sqlite3.connect(str(db_file))
    rows = conn.execute("SELECT title FROM items").fetchall()
    conn.close()
    assert [r[0] for r in rows] == ["Original Item 1"]


@pytest.mark.asyncio
async def test_restore_refuses_when_service_locked(tmp_path: Path):
    db_file = tmp_path / "aipulse.db"
    backup_dir = tmp_path / "backups"

    conn = sqlite3.connect(str(db_file))
    conn.execute("CREATE TABLE test (id INTEGER PRIMARY KEY)")
    conn.commit()
    conn.close()

    backup_path = run_backup(db_path=str(db_file), backup_dir=str(backup_dir))

    # Hold the api lock
    lock = ProcessFileLock(str(tmp_path / "api.lock"))
    assert lock.acquire() is True

    try:
        with pytest.raises(RuntimeError, match="Cannot restore while service is running"):
            restore_backup(backup_path, target_db_path=str(db_file), assume_yes=True)
    finally:
        lock.release()


@pytest.mark.asyncio
async def test_watchdog_healthy_when_recent_success():
    async with aiosqlite.connect(":memory:") as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        recent_time = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        await db.execute(
            "INSERT INTO pipeline_runs (started_at, finished_at, status) VALUES (?, ?, 'completed')",
            (recent_time, recent_time),
        )
        await db.commit()

        result = await check_pipeline_watchdog(db)
        assert result["status"] == "healthy"
        assert result["hours_since_last_success"] < 24.0


@pytest.mark.asyncio
async def test_watchdog_triggers_alert_when_stalled_and_suppresses_repeat():
    async with aiosqlite.connect(":memory:") as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        # 30 hours ago completed run
        old_time = (datetime.now(timezone.utc) - timedelta(hours=30)).isoformat()
        await db.execute(
            "INSERT INTO pipeline_runs (started_at, finished_at, status) VALUES (?, ?, 'completed')",
            (old_time, old_time),
        )
        await db.commit()

        with patch("app.pipeline.watchdog.send_telegram_text", new_callable=AsyncMock) as mock_send:
            mock_send.return_value = True

            # First check: alert dispatched
            res1 = await check_pipeline_watchdog(db)
            assert res1["status"] == "alert_dispatched"
            assert mock_send.call_count == 1
            assert "30.0 hours" in mock_send.call_args[0][0] or "hours" in mock_send.call_args[0][0]

            # Second check: within 24h, should be suppressed
            res2 = await check_pipeline_watchdog(db)
            assert res2["status"] == "stalled_suppressed"
            assert mock_send.call_count == 1  # No additional alert sent!


@pytest.mark.asyncio
async def test_admin_status_endpoint(client: AsyncClient):
    resp = await client.get("/admin/status")
    assert resp.status_code == 200
    data = resp.json()

    assert "system_status" in data
    assert data["system_status"] in ("healthy", "degraded", "warning")
    assert "items_ingested_today" in data
    assert "pending_items_count" in data
    assert "failed_items_count" in data
    assert "llm_usage_today" in data
    assert "source_health" in data
    assert "database_size_bytes" in data
    assert "database_size_human" in data
    assert "watchdog" in data
    assert data["watchdog"]["status"] in ("healthy", "stalled_suppressed", "alert_dispatched", "alert_attempted")


@pytest.mark.asyncio
async def test_source_health_304_not_modified():
    async with aiosqlite.connect(":memory:") as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        # Seed source
        await db.execute(
            "INSERT INTO sources (id, name, type, url, feed_url) VALUES (1, 'Test 304 Feed', 'rss', 'https://example.com', 'https://example.com/rss.xml')"
        )
        # Pre-seed with 2 consecutive empty runs
        await db.execute(
            "INSERT INTO source_health (source_id, consecutive_empty_runs, health_status, not_modified) VALUES (1, 2, 'healthy', 0)"
        )
        await db.commit()

        from app.pipeline.source_health import record_source_success
        # Simulate 304 Not Modified outcome
        await record_source_success(source_id=1, fetched=0, db=db, not_modified=True)

        async with db.execute("SELECT * FROM source_health WHERE source_id = 1") as cur:
            row = await cur.fetchone()

        assert row["consecutive_empty_runs"] == 0
        assert row["health_status"] == "healthy"
        assert row["not_modified"] == 1
        assert row["last_fetched_count"] == 0
        assert row["last_success_at"] is not None


def test_backup_retention_keeps_7_of_9_files(tmp_path: Path):
    backup_dir = tmp_path / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)

    # Create 9 distinct daily backup files (days 01 to 09)
    for day in range(1, 10):
        f = backup_dir / f"aipulse-202610{day:02d}-1200.db"
        f.write_text(f"backup-day-{day}")

    assert len(list(backup_dir.glob("aipulse-*.db"))) == 9

    kept = rotate_backups(backup_dir, keep_days=7)

    # Must retain exactly the 7 newest days (03..09) and delete the 2 oldest (01..02)
    assert len(kept) == 7
    remaining_names = sorted(p.name for p in backup_dir.glob("aipulse-*.db"))
    expected_names = [f"aipulse-2026100{d}-1200.db" for d in range(3, 10)]
    assert remaining_names == expected_names
    assert not (backup_dir / "aipulse-20261001-1200.db").exists()
    assert not (backup_dir / "aipulse-20261002-1200.db").exists()

