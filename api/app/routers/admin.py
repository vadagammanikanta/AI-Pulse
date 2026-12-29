"""
Admin router — pipeline trigger and stats.

IMPORTANT: Admin routes require the X-API-Key header and must NOT be
proxied through the Next.js frontend.  They are intended for direct
server-to-server or CLI access only.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
import aiosqlite

from app.database import get_db
from app.dependencies import verify_api_key

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", dependencies=[Depends(verify_api_key)])


# ---------------------------------------------------------------------------
# Response models
# ---------------------------------------------------------------------------

class PipelineRunResponse(BaseModel):
    message: str
    run_id: int | None = None


class StatsResponse(BaseModel):
    items_total: int
    items_today: int
    sources_active: int
    llm_usage_today: dict[str, int]
    last_run: dict | None
    cache_size: int
    source_health: list[dict] = []


# ---------------------------------------------------------------------------
# Background pipeline trigger
# ---------------------------------------------------------------------------

_pipeline_lock = asyncio.Lock()


async def _run_pipeline_bg() -> None:
    """Run the pipeline in the background, guarded by a lock (no concurrency)."""
    from app.pipeline.run import run_pipeline

    if _pipeline_lock.locked():
        logger.warning("admin_pipeline_skipped — already running")
        return

    async with _pipeline_lock:
        try:
            stats = await run_pipeline()
            logger.info("admin_pipeline_done stats=%s", stats)
        except Exception as exc:
            logger.error("admin_pipeline_error err=%s", exc)


@router.post("/pipeline/run", response_model=PipelineRunResponse)
async def trigger_pipeline(
    background_tasks: BackgroundTasks,
    db: aiosqlite.Connection = Depends(get_db),
) -> PipelineRunResponse:
    """
    Manually trigger a pipeline run.  Returns immediately; runs in background.
    Call GET /admin/stats to check progress.
    """
    if _pipeline_lock.locked():
        raise HTTPException(status_code=409, detail="Pipeline already running")

    background_tasks.add_task(_run_pipeline_bg)
    return PipelineRunResponse(message="Pipeline started in background")


@router.post("/seed")
async def seed_default_sources(
    db: aiosqlite.Connection = Depends(get_db),
) -> dict:
    """Idempotently seed default ingestion sources into the database."""
    from app.tools.seed_sources import SOURCES, seed

    await seed(db=db)
    return {"message": f"Seeded {len(SOURCES)} default sources"}


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

@router.get("/stats", response_model=StatsResponse)
async def get_stats(
    db: aiosqlite.Connection = Depends(get_db),
) -> StatsResponse:
    today = date.today().isoformat()

    async with db.execute("SELECT COUNT(*) FROM items") as cur:
        items_total = (await cur.fetchone())[0]

    async with db.execute(
        "SELECT COUNT(*) FROM items WHERE DATE(processed_at) = ?", (today,)
    ) as cur:
        items_today = (await cur.fetchone())[0]

    async with db.execute("SELECT COUNT(*) FROM sources WHERE active = 1") as cur:
        sources_active = (await cur.fetchone())[0]

    async with db.execute(
        "SELECT provider, requests FROM llm_daily_usage WHERE date = ?", (today,)
    ) as cur:
        usage_rows = await cur.fetchall()
    llm_usage_today = {r[0]: r[1] for r in usage_rows}

    async with db.execute(
        "SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT 1"
    ) as cur:
        run_row = await cur.fetchone()

    last_run = None
    if run_row:
        last_run = {
            "id": run_row["id"],
            "started_at": run_row["started_at"],
            "finished_at": run_row["finished_at"],
            "status": run_row["status"],
            "items_ingested": run_row["items_ingested"],
            "items_llm_processed": run_row["items_llm_processed"],
            "items_skipped": run_row["items_skipped"],
            "items_retried": run_row["items_retried"],
            "error_message": run_row["error_message"],
        }

    async with db.execute("SELECT COUNT(*) FROM llm_cache") as cur:
        cache_size = (await cur.fetchone())[0]

    async with db.execute(
        """
        SELECT s.id, s.name, s.type, sh.last_success_at,
               COALESCE(sh.last_fetched_count, 0) as last_fetched_count,
               COALESCE(sh.last_new_count, 0) as last_new_count,
               COALESCE(sh.last_deduped_count, 0) as last_deduped_count,
               COALESCE(sh.last_filtered_count, 0) as last_filtered_count,
               COALESCE(sh.consecutive_empty_runs, 0) as consecutive_empty_runs,
               sh.last_error, COALESCE(sh.health_status, 'healthy') as health_status,
               COALESCE(sh.not_modified, 0) as not_modified
        FROM sources s
        LEFT JOIN source_health sh ON s.id = sh.source_id
        WHERE s.active = 1
        """
    ) as cur:
        sh_rows = await cur.fetchall()
    source_health = [dict(r) for r in sh_rows]

    return StatsResponse(
        items_total=items_total,
        items_today=items_today,
        sources_active=sources_active,
        llm_usage_today=llm_usage_today,
        last_run=last_run,
        cache_size=cache_size,
        source_health=source_health,
    )


# ---------------------------------------------------------------------------
# Detailed System Status (/admin/status)
# ---------------------------------------------------------------------------

class ProviderUsageStatus(BaseModel):
    used: int
    limit: int | None = None
    remaining: int | None = None
    pct_used: float | None = None
    status: str = "unverified"


class StatusResponse(BaseModel):
    system_status: str
    last_run: dict | None
    items_ingested_today: int
    pending_items_count: int
    failed_items_count: int
    llm_usage_today: dict[str, ProviderUsageStatus]
    source_health: list[dict]
    database_size_bytes: int
    database_size_human: str
    last_backup_time: str | None
    watchdog: dict


def _format_size(size_bytes: int) -> str:
    for unit in ["B", "KB", "MB", "GB"]:
        if size_bytes < 1024.0:
            return f"{size_bytes:.1f} {unit}"
        size_bytes /= 1024.0
    return f"{size_bytes:.1f} TB"


@router.get("/status", response_model=StatusResponse)
async def get_system_status(
    db: aiosqlite.Connection = Depends(get_db),
) -> StatusResponse:
    from pathlib import Path
    import os
    from datetime import datetime, timezone
    from app.config import settings
    from app.pipeline.watchdog import check_pipeline_watchdog

    today = date.today().isoformat()

    # 1. Last run
    async with db.execute("SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT 1") as cur:
        run_row = await cur.fetchone()

    last_run = None
    if run_row:
        last_run = {
            "id": run_row["id"],
            "started_at": run_row["started_at"],
            "finished_at": run_row["finished_at"],
            "status": run_row["status"],
            "items_ingested": run_row["items_ingested"],
            "items_llm_processed": run_row["items_llm_processed"],
            "items_skipped": run_row["items_skipped"],
            "items_retried": run_row["items_retried"],
            "error_message": run_row["error_message"],
        }

    # 2. Items counts
    async with db.execute("SELECT COUNT(*) FROM raw_items WHERE DATE(ingested_at) = ?", (today,)) as cur:
        items_ingested_today = (await cur.fetchone())[0]

    async with db.execute("SELECT COUNT(*) FROM raw_items WHERE status = 'pending'") as cur:
        pending_items_count = (await cur.fetchone())[0]

    async with db.execute("SELECT COUNT(*) FROM raw_items WHERE status = 'failed'") as cur:
        failed_items_count = (await cur.fetchone())[0]

    # 3. LLM usage today vs configured daily limits
    provider_limits = {
        "groq": settings.groq_daily_limit,
        "gemini": settings.gemini_daily_limit,
        "ollama": settings.ollama_daily_limit,
    }
    async with db.execute("SELECT provider, requests FROM llm_daily_usage WHERE date = ?", (today,)) as cur:
        usage_rows = await cur.fetchall()
    usage_dict = {r[0]: r[1] for r in usage_rows}

    llm_usage_today: dict[str, ProviderUsageStatus] = {}
    for prov in settings.llm_provider_order:
        used = usage_dict.get(prov, 0)
        lim = provider_limits.get(prov)
        if lim is not None and lim > 0:
            pct = round((used / lim) * 100.0, 1)
            rem = max(0, lim - used)
            st = "verified"
        else:
            pct = None
            rem = None
            st = "unverified"
        llm_usage_today[prov] = ProviderUsageStatus(
            used=used,
            limit=lim,
            remaining=rem,
            pct_used=pct,
            status=st,
        )

    # 4. Source health table
    async with db.execute(
        """
        SELECT s.id, s.name, s.type, sh.last_success_at,
               COALESCE(sh.last_fetched_count, 0) as last_fetched_count,
               COALESCE(sh.last_new_count, 0) as last_new_count,
               COALESCE(sh.last_deduped_count, 0) as last_deduped_count,
               COALESCE(sh.last_filtered_count, 0) as last_filtered_count,
               COALESCE(sh.consecutive_empty_runs, 0) as consecutive_empty_runs,
               sh.last_error, COALESCE(sh.health_status, 'healthy') as health_status,
               COALESCE(sh.not_modified, 0) as not_modified
        FROM sources s
        LEFT JOIN source_health sh ON s.id = sh.source_id
        WHERE s.active = 1
        ORDER BY s.id ASC
        """
    ) as cur:
        sh_rows = await cur.fetchall()
    source_health = [dict(r) for r in sh_rows]

    # 5. Database size
    db_file = Path(settings.db_path)
    db_size = db_file.stat().st_size if db_file.exists() else 0

    # 6. Last backup time
    backup_dir = Path("data/backups")
    last_backup_time = None
    if backup_dir.exists():
        backups = sorted(backup_dir.glob("aipulse-*.db"), key=lambda p: p.stat().st_mtime, reverse=True)
        if backups:
            mtime = backups[0].stat().st_mtime
            last_backup_time = datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()

    # 7. Watchdog status
    watchdog = await check_pipeline_watchdog(db)

    # 8. Overall system health indicator
    any_unhealthy_source = any(s.get("health_status") == "unhealthy" for s in source_health)
    is_watchdog_stalled = watchdog.get("status") in ("alert_dispatched", "alert_attempted", "stalled_suppressed")
    last_run_failed = bool(last_run and last_run.get("status") == "failed")

    if any_unhealthy_source or is_watchdog_stalled or last_run_failed:
        system_status = "degraded"
    elif pending_items_count > 50 or failed_items_count > 10:
        system_status = "warning"
    else:
        system_status = "healthy"

    return StatusResponse(
        system_status=system_status,
        last_run=last_run,
        items_ingested_today=items_ingested_today,
        pending_items_count=pending_items_count,
        failed_items_count=failed_items_count,
        llm_usage_today=llm_usage_today,
        source_health=source_health,
        database_size_bytes=db_size,
        database_size_human=_format_size(db_size),
        last_backup_time=last_backup_time,
        watchdog=watchdog,
    )

