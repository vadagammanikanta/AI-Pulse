"""
Pipeline watchdog CLI tool.

Runs the watchdog check on demand — can be triggered via OS cron / Task Scheduler
even if the main API server or pipeline process is not running.

Usage:
  python -m app.tools.watchdog
"""
from __future__ import annotations

import asyncio
import json
import logging
import sys
from pathlib import Path

import aiosqlite

from app.config import settings
from app.database import init_db
from app.pipeline.watchdog import check_pipeline_watchdog

logging.basicConfig(
    level=settings.log_level,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)


async def main_async() -> int:
    db_path = settings.db_path
    if db_path != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)
        result = await check_pipeline_watchdog(db)

    print(json.dumps(result, indent=2))
    # Return 0 for healthy or suppressed, 1 if alert was dispatched (stalled)
    if result.get("status") in ("alert_dispatched", "alert_attempted"):
        return 1
    return 0


def main() -> None:
    code = asyncio.run(main_async())
    sys.exit(code)


if __name__ == "__main__":
    main()
