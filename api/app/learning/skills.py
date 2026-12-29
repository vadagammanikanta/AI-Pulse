"""
Skill normalization and derivation for My Learning.

Extracts `skill_gained` from items' `learning_module_json`, normalizes the strings,
collapses near-duplicates, and maintains the `skills` and `item_skills` tables.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

import aiosqlite

from app.config import settings

logger = logging.getLogger(__name__)

# Leading filler prefixes to strip
_PREFIX_STRIP_RE = re.compile(
    r"^(how\s+to\s+|learn(ing)?\s+(to\s+)?|understand(ing)?\s+|master(ing)?\s+|intro(duction)?\s+to\s+|overview\s+of\s+|guide\s+to\s+|basics\s+of\s+|practical\s+)",
    re.IGNORECASE,
)

# Canonical mapping for common near-duplicate skill names
_CANONICAL_SYNONYMS = {
    "llm eval": "llm evaluation",
    "evaluating llms": "llm evaluation",
    "prompt cache": "prompt caching",
    "fine tune": "fine tuning",
    "finetuning": "fine tuning",
    "fine-tuning": "fine tuning",
    "rag pipeline": "rag architectures",
    "rag systems": "rag architectures",
    "agentic workflow": "agentic workflows",
    "ai agents": "agentic workflows",
    "agent workflows": "agentic workflows",
    "model quantization": "quantization",
    "quantizing models": "quantization",
    "local inference": "local model inference",
    "model serving": "llm serving",
    "vllm serving": "llm serving",
}


def normalize_skill(raw_name: str | None) -> str:
    """
    Produce a clean, lowercased, trimmed canonical key for a skill name.
    """
    if not raw_name:
        return ""

    text = raw_name.strip().lower()

    # Replace punctuation and hyphens with spaces
    text = re.sub(r"[-_./\\:;,!?()\[\]\"']", " ", text)

    # Collapse whitespace
    text = re.sub(r"\s+", " ", text).strip()

    # Strip conversational / tutorial filler prefixes
    text = _PREFIX_STRIP_RE.sub("", text).strip()

    # Apply canonical synonyms if matched
    if text in _CANONICAL_SYNONYMS:
        text = _CANONICAL_SYNONYMS[text]

    return text.strip()


async def extract_and_link_skills_for_item(
    item_id: int,
    learning_module_json: str | dict | None,
    db: aiosqlite.Connection,
) -> str | None:
    """
    Extract skill from learning_module_json, upsert skill, and link to item.
    Returns normalized skill name if linked, else None.
    """
    if not learning_module_json:
        return None

    if isinstance(learning_module_json, str):
        try:
            lm_data = json.loads(learning_module_json)
        except Exception:
            return None
    elif isinstance(learning_module_json, dict):
        lm_data = learning_module_json
    else:
        return None

    raw_skill = lm_data.get("skill_gained")
    if not raw_skill or not isinstance(raw_skill, str):
        return None

    norm_skill = normalize_skill(raw_skill)
    if not norm_skill or len(norm_skill) < 2:
        return None

    # Capitalized display name from raw (trimmed)
    display_name = raw_skill.strip()

    # 1. Upsert skill
    await db.execute(
        """
        INSERT INTO skills (name, normalized_name)
        VALUES (?, ?)
        ON CONFLICT(normalized_name) DO UPDATE SET
            name = CASE WHEN LENGTH(excluded.name) < LENGTH(skills.name) THEN excluded.name ELSE skills.name END
        """,
        (display_name, norm_skill),
    )

    # 2. Get skill ID
    async with db.execute(
        "SELECT id FROM skills WHERE normalized_name = ?", (norm_skill,)
    ) as cur:
        row = await cur.fetchone()
        if not row:
            return None
        skill_id = row[0]

    # 3. Link item_skills
    await db.execute(
        """
        INSERT OR IGNORE INTO item_skills (item_id, skill_id)
        VALUES (?, ?)
        """,
        (item_id, skill_id),
    )

    return norm_skill


async def get_skills_with_progress(db: aiosqlite.Connection) -> list[dict[str, Any]]:
    """
    Fetch all skills grouped by canonical skill_area:
    - skill_area name
    - total_items (in area)
    - completed_items (in area)
    - progress_pct (per area)
    - skills: list of specific skill_gained items with details
    """
    # 1. Fetch item-level data with skill_area and skills
    async with db.execute(
        """
        SELECT i.id as item_id,
               COALESCE(i.skill_area, 'other') as skill_area,
               s.id as skill_id,
               s.name as skill_name,
               s.normalized_name,
               CASE WHEN lp.status = 'done' THEN 1 ELSE 0 END as is_done
        FROM items i
        LEFT JOIN item_skills isk ON i.id = isk.item_id
        LEFT JOIN skills s ON isk.skill_id = s.id
        LEFT JOIN learning_progress lp ON i.id = lp.item_id
        """
    ) as cur:
        rows = await cur.fetchall()

    area_items_seen: dict[str, set[int]] = {}
    area_done_items: dict[str, set[int]] = {}
    area_skills_map: dict[str, dict[int, dict[str, Any]]] = {}

    for r in rows:
        area = r["skill_area"]
        if area not in settings.skill_areas:
            area = "other"

        item_id = r["item_id"]
        is_done = bool(r["is_done"])

        area_items_seen.setdefault(area, set()).add(item_id)
        if is_done:
            area_done_items.setdefault(area, set()).add(item_id)

        skill_id = r["skill_id"]
        if skill_id:
            s_dict = area_skills_map.setdefault(area, {})
            if skill_id not in s_dict:
                s_dict[skill_id] = {
                    "id": skill_id,
                    "name": r["skill_name"],
                    "normalized_name": r["normalized_name"],
                    "total_items": 0,
                    "completed_items": 0,
                    "_item_ids": set(),
                }
            if item_id not in s_dict[skill_id]["_item_ids"]:
                s_dict[skill_id]["_item_ids"].add(item_id)
                s_dict[skill_id]["total_items"] += 1
                if is_done:
                    s_dict[skill_id]["completed_items"] += 1

    # Include all configured skill areas (even if 0 items)
    ordered_areas = list(settings.skill_areas)
    results = []

    for area in ordered_areas:
        total = len(area_items_seen.get(area, set()))
        if total == 0:
            continue
        completed = len(area_done_items.get(area, set()))
        pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0

        skills_list = []
        if area in area_skills_map:
            for s_info in area_skills_map[area].values():
                s_total = s_info["total_items"]
                s_done = s_info["completed_items"]
                s_pct = round((s_done / s_total) * 100.0, 1) if s_total > 0 else 0.0
                skills_list.append({
                    "id": s_info["id"],
                    "name": s_info["name"],
                    "normalized_name": s_info["normalized_name"],
                    "total_items": s_total,
                    "completed_items": s_done,
                    "progress_pct": s_pct,
                })
            skills_list.sort(key=lambda x: (x["completed_items"], x["total_items"]), reverse=True)

        results.append({
            "skill_area": area,
            "name": area,  # compatibility
            "total_items": total,
            "completed_items": completed,
            "progress_pct": pct,
            "skills": skills_list,
        })

    # Sort areas by completed desc, then total desc
    results.sort(key=lambda x: (x["completed_items"], x["total_items"]), reverse=True)
    return results

