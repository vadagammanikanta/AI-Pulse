"""
Streak calculation and learning activity tracking.

Honors timezone Asia/Kolkata (UTC+5:30) for calendar day boundaries.
A day counts if at least one lesson was completed on that calendar day.
Multiple completions on the same day count as 1 active day for streak purposes.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Any

import aiosqlite

logger = logging.getLogger(__name__)

KOLKATA_TZ = ZoneInfo("Asia/Kolkata")


def parse_kolkata_date(iso_str: str | None) -> date | None:
    """Parse an ISO timestamp and return its calendar date in Asia/Kolkata."""
    if not iso_str:
        return None
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(KOLKATA_TZ).date()
    except Exception:
        return None


def calculate_streak(
    completion_dates: list[date],
    reference_today: date | None = None,
) -> tuple[int, int]:
    """
    Calculate (current_streak, longest_streak) from a list of completed calendar dates.
    Multiple completions on the same day are collapsed into a single active day.
    Gaps break the streak.
    If neither today nor yesterday had a completion, current_streak is 0.
    """
    if not completion_dates:
        return 0, 0

    unique_dates = sorted(set(completion_dates))
    today = reference_today or datetime.now(KOLKATA_TZ).date()
    yesterday = today - timedelta(days=1)

    # 1. Longest streak calculation
    longest_streak = 0
    current_run = 0
    prev_d: date | None = None

    for d in unique_dates:
        if prev_d is None:
            current_run = 1
        elif d == prev_d + timedelta(days=1):
            current_run += 1
        else:
            current_run = 1
        prev_d = d
        if current_run > longest_streak:
            longest_streak = current_run

    # 2. Current streak calculation
    current_streak = 0
    date_set = set(unique_dates)

    if today in date_set:
        check_d = today
    elif yesterday in date_set:
        check_d = yesterday
    else:
        check_d = None

    if check_d is not None:
        while check_d in date_set:
            current_streak += 1
            check_d -= timedelta(days=1)

    return current_streak, longest_streak


def generate_last_7_days_activity(
    completion_dates: list[date],
    reference_today: date | None = None,
) -> list[dict[str, Any]]:
    """
    Returns 7-day activity history ending on reference_today in Asia/Kolkata.
    """
    today = reference_today or datetime.now(KOLKATA_TZ).date()
    counts_by_date: dict[date, int] = {}
    for d in completion_dates:
        counts_by_date[d] = counts_by_date.get(d, 0) + 1

    activity = []
    for offset in range(6, -1, -1):
        day_date = today - timedelta(days=offset)
        count = counts_by_date.get(day_date, 0)
        activity.append({
            "date": day_date.isoformat(),
            "day": day_date.strftime("%a"),
            "count": count,
            "active": count > 0,
            "is_today": day_date == today,
        })
    return activity


async def get_learning_progress_summary(
    db: aiosqlite.Connection,
    reference_today: date | None = None,
) -> dict[str, Any]:
    """
    Compute summary metrics:
    - total done / todo
    - current streak & longest streak (Asia/Kolkata)
    - 7-day activity bar
    - top completed skills
    """
    # 1. Total items count
    async with db.execute("SELECT COUNT(*) FROM items") as cur:
        total_items = (await cur.fetchone())[0]

    # 2. Completed items
    async with db.execute(
        "SELECT item_id, completed_at FROM learning_progress WHERE status = 'done'"
    ) as cur:
        done_rows = await cur.fetchall()

    done_count = len(done_rows)
    todo_count = max(0, total_items - done_count)

    # 3. Completion dates in Asia/Kolkata
    completion_dates = []
    for r in done_rows:
        d = parse_kolkata_date(r["completed_at"])
        if d:
            completion_dates.append(d)

    current_streak, longest_streak = calculate_streak(completion_dates, reference_today)
    last_7_days = generate_last_7_days_activity(completion_dates, reference_today)

    # 4. Top skills grouped by skill_area
    async with db.execute(
        """
        SELECT COALESCE(i.skill_area, 'other') as skill_area,
               COUNT(DISTINCT lp.item_id) as completed_count,
               COUNT(DISTINCT i_all.id) as total_count,
               GROUP_CONCAT(DISTINCT s.name) as skills_concat
        FROM items i
        JOIN learning_progress lp ON i.id = lp.item_id AND lp.status = 'done'
        LEFT JOIN item_skills isk ON i.id = isk.item_id
        LEFT JOIN skills s ON isk.skill_id = s.id
        LEFT JOIN items i_all ON COALESCE(i.skill_area, 'other') = COALESCE(i_all.skill_area, 'other')
        GROUP BY COALESCE(i.skill_area, 'other')
        ORDER BY completed_count DESC, skill_area ASC
        LIMIT 5
        """
    ) as cur:
        raw_top = await cur.fetchall()

    top_skills = []
    for r in raw_top:
        done_c = r["completed_count"]
        tot_c = r["total_count"]
        pct = round((done_c / tot_c) * 100.0, 1) if tot_c > 0 else 0.0
        skills_sub = [s.strip() for s in (r["skills_concat"] or "").split(",") if s.strip()]
        top_skills.append({
            "skill_area": r["skill_area"],
            "name": r["skill_area"],
            "completed_count": done_c,
            "total_count": tot_c,
            "progress_pct": pct,
            "skills": skills_sub,
        })

    last_completed_at = None
    for r in done_rows:
        cat = r["completed_at"]
        if cat and (last_completed_at is None or cat > last_completed_at):
            last_completed_at = cat

    return {
        "items_completed": done_count,
        "todo_count": todo_count,
        "total_items": total_items,
        "current_streak_days": current_streak,
        "longest_streak_days": longest_streak,
        "last_completed_at": last_completed_at,
        "activity_7d": last_7_days,
        "top_skills": top_skills,
    }
