"""
Skill backfill tool.

Extracts skill_gained from all existing items' learning_module_json,
normalizes skill names, populates `skills` and `item_skills` tables,
and reports summary counts and the top 10 most common skills.

Usage:
  python -m app.tools.backfill_skills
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
from app.learning.skills import extract_and_link_skills_for_item, normalize_skill
from app.learning.skill_classifier import classify_and_assign_skill_areas

logging.basicConfig(
    level=settings.log_level,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)


import argparse


async def backfill_skills(db: aiosqlite.Connection, force: bool = False) -> dict:
    # 1. Fetch all items with non-empty learning_module_json or descriptions
    async with db.execute(
        """
        SELECT id, title, category, skill_area, learning_module_json,
               what_is_new, why_it_matters
        FROM items ORDER BY id ASC
        """
    ) as cur:
        rows = await cur.fetchall()

    total_items = len(rows)
    items_with_skill = 0
    extracted_counts: dict[str, int] = {}
    merges: list[dict] = []
    items_for_classifier: list[dict] = []

    for item in rows:
        item_id = item["id"]
        title = item["title"]
        cat = item["category"]
        curr_area = item["skill_area"]
        lm_str = item["learning_module_json"]
        raw_skill = ""
        key_idea = ""

        if lm_str:
            try:
                lm = json.loads(lm_str)
                raw_skill = lm.get("skill_gained", "") or ""
                key_idea = lm.get("key_idea", "") or ""
                if not key_idea and lm.get("tutorial_5min"):
                    key_idea = lm.get("tutorial_5min")[:200]
            except Exception:
                pass

        if not key_idea:
            # Fallback for items without explicit key_idea in learning module (e.g. news items)
            key_idea = (item["what_is_new"] or item["why_it_matters"] or "")[:200]

        if raw_skill and isinstance(raw_skill, str) and raw_skill.strip():
            norm_skill = normalize_skill(raw_skill)
            if norm_skill:
                items_with_skill += 1
                extracted_counts[norm_skill] = extracted_counts.get(norm_skill, 0) + 1
                if raw_skill.strip().lower() != norm_skill:
                    merges.append({
                        "item_id": item_id,
                        "raw": raw_skill.strip(),
                        "normalized": norm_skill,
                    })
                await extract_and_link_skills_for_item(item_id, lm_str, db)

        items_for_classifier.append({
            "id": item_id,
            "title": title,
            "category": cat,
            "skill_area": curr_area,
            "skill_gained": raw_skill,
            "key_idea": key_idea,
        })

    await db.commit()

    # 2. Run batched, cached classification for skill areas
    assigned_areas = await classify_and_assign_skill_areas(
        items_for_classifier, db, force_refresh=force
    )

    # 3. Query distinct skills in DB
    async with db.execute("SELECT COUNT(*) FROM skills") as cur:
        distinct_skills_count = (await cur.fetchone())[0]

    async with db.execute("SELECT COUNT(*) FROM item_skills") as cur:
        total_links = (await cur.fetchone())[0]

    # 4. Query top 10 most common skills
    async with db.execute(
        """
        SELECT s.name, s.normalized_name, COUNT(isk.item_id) as item_count
        FROM skills s
        JOIN item_skills isk ON s.id = isk.skill_id
        GROUP BY s.id
        ORDER BY item_count DESC, s.name ASC
        LIMIT 10
        """
    ) as cur:
        top_10 = [dict(r) for r in await cur.fetchall()]

    # 5. Query counts per skill area
    async with db.execute(
        """
        SELECT COALESCE(skill_area, 'other') as area, COUNT(*) as cnt
        FROM items
        GROUP BY COALESCE(skill_area, 'other')
        ORDER BY cnt DESC, area ASC
        """
    ) as cur:
        area_counts = [dict(r) for r in await cur.fetchall()]

    # 6. Query skill_area_source breakdown (llm vs heuristic)
    async with db.execute(
        """
        SELECT COALESCE(skill_area_source, 'unknown') as src, COUNT(*) as cnt
        FROM items
        GROUP BY COALESCE(skill_area_source, 'unknown')
        ORDER BY cnt DESC
        """
    ) as cur:
        source_counts = [dict(r) for r in await cur.fetchall()]

    return {
        "total_items": total_items,
        "items_with_skill": items_with_skill,
        "distinct_skills_count": distinct_skills_count,
        "total_item_skill_links": total_links,
        "top_10_skills": top_10,
        "sample_merges": merges[:10],
        "total_merges": len(merges),
        "area_counts": area_counts,
        "source_counts": source_counts,
    }


async def main_async(force: bool = False) -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    db_path = settings.db_path
    if db_path != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)
        stats = await backfill_skills(db, force=force)

    print("=== SKILL BACKFILL SUMMARY ===")
    print(f"Total items inspected:        {stats['total_items']}")
    print(f"Items with skill_gained:      {stats['items_with_skill']}")
    print(f"Distinct normalized skills:   {stats['distinct_skills_count']}")
    print(f"Total item-skill links:       {stats['total_item_skill_links']}")
    print(f"Total transformations/merges: {stats['total_merges']}")

    print("\n=== COUNTS PER SKILL AREA ===")
    total_assigned = 0
    for ac in stats["area_counts"]:
        pct = (ac['cnt'] / stats['total_items'] * 100) if stats['total_items'] > 0 else 0
        flag = " [TARGET MET]" if (pct <= 25 and (ac['area'] != 'other' or pct < 10)) else ""
        print(f" - {ac['area']:<40} : {ac['cnt']:3d} items ({pct:5.1f}%){flag}")
        total_assigned += ac["cnt"]
    print(f" Total classified items: {total_assigned}")

    print("\n=== CLASSIFICATION SOURCE BREAKDOWN ===")
    for sc in stats.get("source_counts", []):
        print(f" - {sc['src']:<12}: {sc['cnt']:3d} items")

    print("\n=== TOP 10 MOST COMMON SKILLS ===")
    for idx, s in enumerate(stats["top_10_skills"], start=1):
        print(f" {idx:2d}. {s['name']} (canonical: '{s['normalized_name']}') — {s['item_count']} items")

    if stats["sample_merges"]:
        print("\n=== SAMPLE NORMALIZATIONS / MERGES ===")
        for m in stats["sample_merges"][:5]:
            print(f" - Raw: {m['raw']!r} -> Normalized: {m['normalized']!r}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Backfill skills and skill areas")
    parser.add_argument("--force", action="store_true", help="Force re-classification bypassing cache")
    args = parser.parse_args()
    asyncio.run(main_async(force=args.force))


if __name__ == "__main__":
    main()
