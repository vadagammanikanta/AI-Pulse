"""
Source health tracking & warning service.

Records per-source execution outcomes (item count, consecutive empty runs, errors).
Marks a source 'unhealthy' after 3 consecutive empty/failed runs.
Sends a Telegram warning at most once per day per unhealthy source.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

import aiosqlite

from app.models.item import Source
from app.notifications.telegram import send_telegram_text

logger = logging.getLogger(__name__)


async def record_source_success(
    source_id: int,
    fetched: int,
    db: aiosqlite.Connection,
    new_items: int = 0,
    deduped: int = 0,
    filtered: int = 0,
    not_modified: bool = False,
) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.execute(
        """
        INSERT INTO source_health (
            source_id, last_success_at, last_item_count, last_fetched_count,
            last_new_count, last_deduped_count, last_filtered_count,
            consecutive_empty_runs, last_error, health_status, not_modified
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, 'healthy', ?)
        ON CONFLICT(source_id) DO UPDATE SET
            last_success_at = excluded.last_success_at,
            last_item_count = excluded.last_item_count,
            last_fetched_count = excluded.last_fetched_count,
            last_new_count = excluded.last_new_count,
            last_deduped_count = excluded.last_deduped_count,
            last_filtered_count = excluded.last_filtered_count,
            consecutive_empty_runs = 0,
            last_error = NULL,
            health_status = 'healthy',
            not_modified = excluded.not_modified
        """,
        (source_id, now_iso, fetched, fetched, new_items, deduped, filtered, 1 if not_modified else 0),
    )
    await db.commit()


async def record_source_failure(
    source: Source,
    error: str,
    db: aiosqlite.Connection,
) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()

    # Get current status
    async with db.execute(
        "SELECT consecutive_empty_runs, last_success_at, last_warning_sent_at FROM source_health WHERE source_id = ?",
        (source.id,),
    ) as cur:
        row = await cur.fetchone()

    empty_runs = (row["consecutive_empty_runs"] if row else 0) + 1
    last_success = row["last_success_at"] if row else None
    last_warn = row["last_warning_sent_at"] if row else None

    now_dt = datetime.now(timezone.utc)
    now_iso = now_dt.isoformat()
    is_weekend = now_dt.weekday() >= 5

    is_arxiv_or_weekday_only = (
        getattr(source, "type", "") == "arxiv"
        or "arxiv" in (getattr(source, "name", "") or "").lower()
        or "arxiv" in (getattr(source, "url", "") or "").lower()
        or "arxiv" in (getattr(source, "feed_url", "") or "").lower()
    )

    if error == "Zero items fetched":
        if is_arxiv_or_weekday_only and is_weekend:
            # arXiv skips Saturday and Sunday (<skipDays>). Zero items on weekends is normal.
            new_status = "healthy"
        elif last_success:
            try:
                ls_dt = datetime.fromisoformat(last_success.replace("Z", "+00:00"))
                empty_days = (now_dt - ls_dt).days
                new_status = "unhealthy" if empty_days >= 3 else "healthy"
            except Exception:
                new_status = "unhealthy" if empty_runs >= 3 else "healthy"
        else:
            # last_success_at is NULL (never succeeded yet)
            new_status = "unhealthy" if empty_runs >= 3 else "healthy"
    else:
        # HTTP / network errors trigger unhealthy after 3 runs
        new_status = "unhealthy" if empty_runs >= 3 else "healthy"

    await db.execute(
        """
        INSERT INTO source_health (
            source_id, last_item_count, last_fetched_count, last_new_count,
            last_deduped_count, last_filtered_count, consecutive_empty_runs,
            last_error, health_status, not_modified
        ) VALUES (?, 0, 0, 0, 0, 0, ?, ?, ?, 0)
        ON CONFLICT(source_id) DO UPDATE SET
            last_item_count = 0,
            last_fetched_count = 0,
            last_new_count = 0,
            last_deduped_count = 0,
            last_filtered_count = 0,
            consecutive_empty_runs = ?,
            last_error = ?,
            health_status = ?,
            not_modified = 0
        """,
        (source.id, empty_runs, error[:500], new_status, empty_runs, error[:500], new_status),
    )
    await db.commit()

    if new_status == "unhealthy":
        logger.warning(
            "source_unhealthy source_id=%d name=%r runs=%d err=%r",
            source.id, source.name, empty_runs, error,
        )
        should_warn = True
        if last_warn:
            try:
                warn_dt = datetime.fromisoformat(last_warn.replace("Z", "+00:00"))
                hours = (datetime.now(timezone.utc) - warn_dt).total_seconds() / 3600.0
                if hours < 24.0:
                    should_warn = False
            except Exception:
                pass

        if should_warn:
            msg = (
                f"⚠️ <b>Source Health Warning</b>\n\n"
                f"Source <b>{source.name}</b> (id={source.id}, type={source.type}) is marked "
                f"<b>UNHEALTHY</b> after {empty_runs} consecutive failed/empty runs.\n"
                f"Last error: <code>{error[:200]}</code>"
            )
            sent = await send_telegram_text(msg)
            if sent:
                await db.execute(
                    "UPDATE source_health SET last_warning_sent_at = ? WHERE source_id = ?",
                    (now_iso, source.id),
                )
                await db.commit()
