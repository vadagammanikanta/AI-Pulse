"""
Learning queue and recommendation engine for My Learning.

Ranks unfinished lessons based on importance, recency (preferring items within
the last 30 days configurable via settings.learning_queue_max_age_days),
and semantic/skill continuity with completed lessons.
Generates specific, honest explanations without claiming 'builds directly'
unless next_topic actually matches.
"""
from __future__ import annotations

import json
import logging
import math
from datetime import datetime, timezone
from typing import Any

import aiosqlite
import numpy as np

from app.config import settings
from app.pipeline.ranker import is_hn_source

logger = logging.getLogger(__name__)


def _deserialize_embedding(raw_emb: Any) -> list[float] | None:
    """Deserialize float32 BLOB bytes or JSON string into a float list."""
    if not raw_emb:
        return None
    try:
        if isinstance(raw_emb, (bytes, bytearray, memoryview)):
            return np.frombuffer(raw_emb, dtype=np.float32).tolist()
        if isinstance(raw_emb, str):
            parsed = json.loads(raw_emb)
            return parsed if isinstance(parsed, list) else None
        if isinstance(raw_emb, list):
            return raw_emb
    except Exception:
        return None
    return None


def _cosine_similarity(vec1: list[float], vec2: list[float]) -> float:
    """Compute cosine similarity between two float vectors."""
    if not vec1 or not vec2 or len(vec1) != len(vec2):
        return 0.0
    dot = sum(a * b for a, b in zip(vec1, vec2))
    norm1 = math.sqrt(sum(a * a for a in vec1))
    norm2 = math.sqrt(sum(b * b for b in vec2))
    if norm1 == 0.0 or norm2 == 0.0:
        return 0.0
    return dot / (norm1 * norm2)


def _parse_iso_dt(dt_str: str | None) -> datetime | None:
    if not dt_str:
        return None
    try:
        clean = dt_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(clean)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


async def get_learning_queue(
    db: aiosqlite.Connection,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """
    Returns up to `limit` unfinished lessons ranked by importance score,
    recency bonus (preferring items from the last 30 days), and similarity
    to completed items, each with an honest, specific one-line explanation.
    """
    # 1. Fetch completed items with embeddings, titles, skill_area, and learning module
    async with db.execute(
        """
        SELECT i.id, i.title, i.embedding, i.category, i.skill_area,
               i.learning_module_json, s.name as skill_name
        FROM learning_progress lp
        JOIN items i ON lp.item_id = i.id
        LEFT JOIN item_skills isk ON i.id = isk.item_id
        LEFT JOIN skills s ON isk.skill_id = s.id
        WHERE lp.status = 'done'
        """
    ) as cur:
        done_rows = await cur.fetchall()

    completed_items = []
    completed_skills = set()
    for r in done_rows:
        emb = _deserialize_embedding(r["embedding"])

        next_topic = ""
        if r["learning_module_json"]:
            try:
                lm = json.loads(r["learning_module_json"])
                next_topic = lm.get("next_topic", "") or ""
            except Exception:
                pass

        completed_items.append({
            "id": r["id"],
            "title": r["title"],
            "embedding": emb,
            "category": r["category"],
            "skill_area": r["skill_area"] or "other",
            "skill": r["skill_name"],
            "next_topic": next_topic.strip(),
        })
        if r["skill_name"]:
            completed_skills.add(r["skill_name"].lower())

    # 2. Fetch candidate unfinished items
    async with db.execute(
        """
        SELECT i.id, i.title, i.url, i.category, i.importance_score,
               i.skill_area, i.learning_module_json, i.embedding,
               i.published_at, i.processed_at, COALESCE(i.archived, 0) as archived,
               s.name AS source_name, s.type AS source_type,
               ri.external_id
        FROM items i
        JOIN sources s ON i.source_id = s.id
        LEFT JOIN raw_items ri ON i.raw_item_id = ri.id
        LEFT JOIN learning_progress lp ON i.id = lp.item_id
        WHERE (lp.status IS NULL OR lp.status = 'todo')
        ORDER BY i.importance_score DESC, i.id DESC
        LIMIT 200
        """
    ) as cur:
        candidate_rows = await cur.fetchall()

    now_dt = datetime.now(timezone.utc)
    max_age_days = float(getattr(settings, "learning_queue_max_age_days", 30))

    def _score_single_candidate(c, is_backlog: bool = False) -> dict[str, Any]:
        item_id = c["id"]
        title = c["title"]
        url = c["url"]
        category = c["category"]
        importance = c["importance_score"] or 50
        is_hn = is_hn_source(
            source_name=c["source_name"],
            source_type=c["source_type"],
            url=url,
            external_id=c["external_id"],
        )
        if is_hn:
            hn_cap = getattr(settings, "hn_importance_cap", 50)
            importance = min(importance, hn_cap)
        skill_area = c["skill_area"] or "other"

        lm = {}
        if c["learning_module_json"]:
            try:
                lm = json.loads(c["learning_module_json"])
            except Exception:
                pass

        skill_gained = lm.get("skill_gained")
        next_topic = lm.get("next_topic")
        tutorial_5min = lm.get("tutorial_5min")
        practice_task = lm.get("practice_task")

        # Parse embedding
        c_emb = _deserialize_embedding(c["embedding"])

        # Calculate recency bonus/decay
        pub_dt = _parse_iso_dt(c["published_at"]) or _parse_iso_dt(c["processed_at"])
        recency_bonus = 0.0
        if pub_dt:
            age_days = max(0.0, (now_dt - pub_dt).total_seconds() / 86400.0)
            if age_days <= max_age_days:
                # Up to +0.15 score boost for recent items within 30 days
                recency_bonus = (1.0 - (age_days / max_age_days)) * 0.15
            else:
                # Slight penalty for older items
                recency_bonus = -0.05

        # Check similarity and next_topic match to completed items
        max_sim = 0.0
        most_similar_completed_title = None
        next_topic_match_title = None

        norm_title = title.lower()
        norm_skill = (skill_gained or "").lower()

        if completed_items:
            for done in completed_items:
                # 1. Check if candidate matches the suggested next_topic of completed item
                nt = done.get("next_topic", "").lower()
                if nt and (nt in norm_title or nt in norm_skill or norm_title in nt or (norm_skill and norm_skill in nt)):
                    next_topic_match_title = done["title"]

                # 2. Check embedding similarity
                if c_emb and done["embedding"]:
                    sim = _cosine_similarity(c_emb, done["embedding"])
                    if sim > max_sim:
                        max_sim = sim
                        most_similar_completed_title = done["title"]

        # Base normalized importance score (0..1)
        imp_norm = importance / 100.0

        # Calculate composite score
        if completed_items:
            # 50% importance, 35% similarity, 15% recency bonus
            composite_score = (0.50 * imp_norm) + (0.35 * max(0.0, max_sim)) + recency_bonus
            if next_topic_match_title:
                composite_score += 0.25  # strong bonus for explicit next_topic progression
            elif skill_gained and skill_gained.lower() in completed_skills:
                composite_score += 0.08
        else:
            # No completions yet: 85% importance + 15% recency
            composite_score = (0.85 * imp_norm) + recency_bonus

        # Generate specific and honest recommendation reason
        if next_topic_match_title:
            reason = f"Suggested next_topic after '{next_topic_match_title[:38]}'"
        elif completed_items and most_similar_completed_title and max_sim >= 0.60:
            reason = f"Related to '{most_similar_completed_title[:32]}', similarity {max_sim:.2f}, area: {skill_area}"
        elif skill_gained and skill_gained.lower() in completed_skills:
            reason = f"Deepens skill '{skill_gained[:35]}', area: {skill_area}"
        elif skill_gained:
            reason = f"Essential {category} lesson covering '{skill_gained[:35]}', area: {skill_area}"
        else:
            reason = f"High-importance {category} release, area: {skill_area} (score: {importance}/100)"

        if is_hn and not reason.startswith("Community post (HN)"):
            reason = f"Community post (HN): {reason}"

        if is_backlog:
            reason = f"Backlog recommendation (older than {int(max_age_days)} days): {reason}"

        return {
            "item_id": item_id,
            "title": title,
            "url": url,
            "category": category,
            "skill_area": skill_area,
            "importance_score": importance,
            "skill_gained": skill_gained,
            "next_topic": next_topic,
            "tutorial_5min": tutorial_5min,
            "practice_task": practice_task,
            "composite_score": composite_score,
            "similarity_to_completed": round(max_sim, 3) if max_sim > 0 else None,
            "recommendation_reason": reason,
        }

    # Split candidates into hard 30-day window and older backlog
    recent_candidates = []
    backlog_candidates = []

    for c in candidate_rows:
        pub_dt = _parse_iso_dt(c["published_at"]) or _parse_iso_dt(c["processed_at"])
        is_recent = False
        if pub_dt:
            age_days = (now_dt - pub_dt).total_seconds() / 86400.0
            if age_days <= max_age_days and not bool(c["archived"]):
                is_recent = True

        if is_recent:
            recent_candidates.append(c)
        else:
            backlog_candidates.append(c)

    scored_recent = [_score_single_candidate(c, is_backlog=False) for c in recent_candidates]
    scored_recent.sort(key=lambda x: x["composite_score"], reverse=True)

    # If at least 3 candidates exist within the 30-day window, use recent exclusively
    if len(scored_recent) >= 3:
        return scored_recent[:limit]

    # Otherwise fall back to older backlog candidates
    scored_backlog = [_score_single_candidate(c, is_backlog=True) for c in backlog_candidates]
    scored_backlog.sort(key=lambda x: x["composite_score"], reverse=True)

    combined = scored_recent + scored_backlog
    return combined[:limit]
