"""
Pipeline watchdog service.

Checks if a successful pipeline run has completed within the configured threshold
(settings.pipeline_watchdog_threshold_hours, default 24h).
Sends at most ONE Telegram alert per 24 hours if the pipeline is stalled.
Never logs or sends secret keys.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

import aiosqlite

from app.config import settings
from app.notifications.telegram import send_telegram_text

logger = logging.getLogger(__name__)


async def check_pipeline_watchdog(db: aiosqlite.Connection) -> dict:
    """
    Evaluate pipeline freshness. If stalled beyond threshold, dispatch Telegram alert.
    Ensures at most one alert is sent per 24h window.
    """
    now = datetime.now(timezone.utc)
    threshold_hours = settings.pipeline_watchdog_threshold_hours

    # 1. Get last successful completed run
    async with db.execute(
        "SELECT id, finished_at FROM pipeline_runs WHERE status = 'completed' ORDER BY id DESC LIMIT 1"
    ) as cur:
        last_success_row = await cur.fetchone()

    last_success_at = last_success_row["finished_at"] if last_success_row else None
    if last_success_at:
        try:
            ls_dt = datetime.fromisoformat(last_success_at.replace("Z", "+00:00"))
            hours_elapsed = (now - ls_dt).total_seconds() / 3600.0
        except Exception:
            hours_elapsed = 999.0
    else:
        # Check if any run exists at all
        async with db.execute("SELECT MIN(started_at) FROM pipeline_runs") as cur:
            first_run = (await cur.fetchone())[0]
        if first_run:
            try:
                fr_dt = datetime.fromisoformat(first_run.replace("Z", "+00:00"))
                hours_elapsed = (now - fr_dt).total_seconds() / 3600.0
            except Exception:
                hours_elapsed = 999.0
        else:
            hours_elapsed = 0.0

    stalled = hours_elapsed >= threshold_hours

    # 2. If healthy, return ok
    if not stalled:
        return {
            "status": "healthy",
            "hours_since_last_success": round(hours_elapsed, 2),
            "threshold_hours": threshold_hours,
            "last_success_at": last_success_at,
        }

    # 3. Pipeline is stalled — check if alert was already sent within last 24h
    async with db.execute(
        "SELECT value FROM app_config WHERE key = 'watchdog_last_alert_at'"
    ) as cur:
        alert_row = await cur.fetchone()

    last_alert_at = alert_row["value"] if alert_row else None
    if last_alert_at:
        try:
            la_dt = datetime.fromisoformat(last_alert_at.replace("Z", "+00:00"))
            since_last_alert = (now - la_dt).total_seconds() / 3600.0
            if since_last_alert < 24.0:
                logger.info(
                    "watchdog_alert_suppressed hours_elapsed=%.1f hours_since_alert=%.1f",
                    hours_elapsed, since_last_alert
                )
                return {
                    "status": "stalled_suppressed",
                    "hours_since_last_success": round(hours_elapsed, 2),
                    "threshold_hours": threshold_hours,
                    "last_success_at": last_success_at,
                    "last_alert_at": last_alert_at,
                    "reason": "Alert already sent in past 24 hours",
                }
        except Exception:
            pass

    # 4. Fetch last error message from failed runs
    async with db.execute(
        "SELECT error_message FROM pipeline_runs WHERE status = 'failed' ORDER BY id DESC LIMIT 1"
    ) as cur:
        failed_row = await cur.fetchone()
    last_error = failed_row["error_message"] if failed_row else "No explicit failure recorded"

    # 5. Format & send Telegram alert
    alert_text = (
        f"🚨 <b>AI Pulse Pipeline Watchdog Alert</b>\n\n"
        f"No successful pipeline run completed in the last <b>{hours_elapsed:.1f} hours</b> "
        f"(configured threshold: {threshold_hours:.0f}h).\n\n"
        f"• <b>Last successful run:</b> <code>{last_success_at or 'Never'}</code>\n"
        f"• <b>Last error:</b> <code>{last_error[:300]}</code>\n"
    )

    logger.warning(
        "watchdog_pipeline_stalled hours_elapsed=%.1f last_success=%s err=%s",
        hours_elapsed, last_success_at, last_error
    )

    alert_sent = await send_telegram_text(alert_text)

    # 6. Record alert timestamp in app_config
    now_iso = now.isoformat()
    await db.execute(
        """
        INSERT INTO app_config (key, value) VALUES ('watchdog_last_alert_at', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (now_iso,),
    )
    await db.commit()

    return {
        "status": "alert_dispatched" if alert_sent else "alert_attempted",
        "hours_since_last_success": round(hours_elapsed, 2),
        "threshold_hours": threshold_hours,
        "last_success_at": last_success_at,
        "last_error": last_error,
        "alert_sent": alert_sent,
    }
