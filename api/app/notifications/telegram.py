"""
Telegram daily digest notification module.

Sends top 5 items by feed_score to Telegram channel/chat.
Skips silently if telegram_bot_token or telegram_chat_id are unset.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import TYPE_CHECKING

import httpx

from app.config import settings
from app.pipeline.ranker import compute_feed_score, is_hn_source

if TYPE_CHECKING:
    import aiosqlite

logger = logging.getLogger(__name__)


def escape_markdown(text: str) -> str:
    """Escape special characters for Telegram Markdown format."""
    if not text:
        return ""
    chars = ["_", "*", "`", "["]
    for c in chars:
        text = text.replace(c, f"\\{c}")
    return text


async def send_telegram_text(text: str, parse_mode: str = "HTML") -> bool:
    """Send a custom message to Telegram. Skips silently if tokens are unset."""
    token = settings.telegram_bot_token
    chat_id = settings.telegram_chat_id
    if not token or not chat_id:
        logger.debug("telegram_text_skipped — token or chat_id unset")
        return False

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                json={"chat_id": chat_id, "text": text, "parse_mode": parse_mode},
            )
            return resp.status_code == 200
    except Exception as exc:
        logger.warning("telegram_send_failed err=%s", exc)
        return False


async def mark_items_as_digested(db: aiosqlite.Connection, item_ids: list[int]) -> None:
    """Mark sent items with current timestamp in items.digested_at."""
    if not item_ids:
        return
    now_iso = datetime.now(timezone.utc).isoformat()
    placeholders = ",".join("?" for _ in item_ids)
    await db.execute(
        f"UPDATE items SET digested_at = ? WHERE id IN ({placeholders})",
        (now_iso, *item_ids),
    )
    await db.commit()
    logger.info("marked_items_as_digested count=%d", len(item_ids))


async def build_telegram_digest_content(db: "aiosqlite.Connection") -> tuple[str, list[dict]]:
    """
    Build digest markdown message and list of top 5 items.
    Applies:
      - Never resend items (digested_at IS NULL)
      - 7-day window for general items; 14-day window for tool/release items
      - Diversity rules: max 2 items per category, max 3 from any one source
      - Mandatory tool: includes at least one tool/release when one exists in last 14 days
      - Title-only interest keyword matching
      - Hacker News: requires points >= hn_digest_min_points, shows "HN points: N" and
        one-line "The poster claims: ..." summary without unattributed factual statements
      - Official sources: no added prefix
      - Excludes "Up next" recommendation item if already in top 5
    """
    from app.pipeline.ranker import compute_feed_score, extract_matched_keywords

    # Fetch undigested active items (7-day window for general items, 14-day window for tools)
    query = """
        SELECT i.*, s.name AS source_name, s.type AS source_type,
               ri.external_id, ri.excerpt AS raw_excerpt
        FROM items i
        JOIN sources s ON i.source_id = s.id
        LEFT JOIN raw_items ri ON i.raw_item_id = ri.id
        WHERE (i.archived = 0 OR i.archived IS NULL)
          AND (i.digested_at IS NULL)
          AND i.published_at IS NOT NULL
          AND (
              datetime(i.published_at) >= datetime('now', '-7 days')
              OR (i.category = 'tool' AND datetime(i.published_at) >= datetime('now', '-14 days'))
          )
        ORDER BY i.published_at DESC
        LIMIT 200
    """
    async with db.execute(query) as cur:
        rows = await cur.fetchall()

    if not rows:
        return "", []

    now_dt = datetime.now(timezone.utc)
    scored_items = []

    for r in rows:
        # Title only for keyword matching
        text_for_kws = r["title"]
        matched_kws = extract_matched_keywords(text_for_kws)

        is_hn = is_hn_source(
            source_name=r["source_name"],
            source_type=r["source_type"],
            url=r["url"],
            external_id=r["external_id"],
        )

        points = 0
        if is_hn:
            # Parse points from raw_excerpt: e.g. "Hacker News story with 236 points and 115 comments."
            raw_excerpt = r["raw_excerpt"] or ""
            m = re.search(r"(\d+)\s+points", raw_excerpt, re.IGNORECASE)
            if m:
                points = int(m.group(1))

            # An HN item must never enter the digest purely via a keyword match.
            # Include HN in the digest only if its HN points exceed configurable threshold.
            min_points = getattr(settings, "hn_digest_min_points", 100)
            if points < min_points:
                continue

        score, _ = compute_feed_score(
            importance_score=r["importance_score"],
            category=r["category"],
            text_for_keywords=text_for_kws,
            published_at_str=r["published_at"],
            now_dt=now_dt,
            is_hn=is_hn,
        )
        scored_items.append((score, r, is_hn, points))

    if not scored_items:
        return "", []

    # Sort all candidates by score descending
    scored_items.sort(key=lambda x: x[0], reverse=True)

    # Apply diversity rules:
    # 1. Include at least one tool/release if present in the last 14 days
    # 2. Max 2 items per category
    # 3. At most 3 items from any one source
    top_5: list[tuple[float, dict, bool, int]] = []
    category_counts: dict[str, int] = {}
    source_counts: dict[int, int] = {}

    tool_candidate = next((it for it in scored_items if it[1]["category"] == "tool"), None)
    if tool_candidate:
        top_5.append(tool_candidate)
        cat = tool_candidate[1]["category"]
        src = tool_candidate[1]["source_id"]
        category_counts[cat] = 1
        source_counts[src] = 1

    for it in scored_items:
        if len(top_5) >= 5:
            break
        if any(sel[1]["id"] == it[1]["id"] for sel in top_5):
            continue
        cat = it[1]["category"]
        src = it[1]["source_id"]
        if category_counts.get(cat, 0) >= 2:
            continue
        if source_counts.get(src, 0) >= 3:
            continue
        top_5.append(it)
        category_counts[cat] = category_counts.get(cat, 0) + 1
        source_counts[src] = source_counts.get(src, 0) + 1

    # If fewer than 5 items selected due to strict category caps, relax category cap (keeping source cap <= 3)
    if len(top_5) < 5:
        for it in scored_items:
            if len(top_5) >= 5:
                break
            if any(sel[1]["id"] == it[1]["id"] for sel in top_5):
                continue
            src = it[1]["source_id"]
            if source_counts.get(src, 0) >= 3:
                continue
            top_5.append(it)
            source_counts[src] = source_counts.get(src, 0) + 1

    # Sort final selected top 5 by score descending
    top_5.sort(key=lambda x: x[0], reverse=True)
    top_5_ids = {r["id"] for _, r, _, _ in top_5}

    # Build digest text
    lines = ["🤖 *AI Pulse Daily Digest*", ""]
    for idx, (score, r, is_hn_item, points) in enumerate(top_5, 1):
        title = escape_markdown(r["title"].strip())
        why_raw = (r["why_it_matters"] or r["what_is_new"] or "").strip()
        url = r["url"].strip()

        lines.append(f"{idx}\\. [{title}]({url})")
        if is_hn_item:
            lines.append(f"HN points: {points}")
            # Use the item title as the factual claim — not the LLM-generated why_it_matters
            # which may attribute embellished commentary to the poster.
            claim_title = escape_markdown(r["title"].strip())
            lines.append(f"💡 *Why it matters:* The poster claims: {claim_title}. Unverified.")
        else:
            # Official sources get no added prefix
            why = escape_markdown(why_raw)
            lines.append(f"💡 *Why it matters:* {why}")
        lines.append("")

    # Learning addition: append current streak and top "up next" lesson (excluding items in top 5)
    try:
        from app.learning.streak import get_learning_progress_summary
        from app.learning.queue import get_learning_queue
        summary = await get_learning_progress_summary(db)
        items_done = summary.get("items_completed", 0)
        streak = summary.get("current_streak_days", 0)
        if items_done > 0 or streak > 0:
            queue = await get_learning_queue(db, limit=10)
            streak_prefix = f"🔥 *{streak}-day streak*" if streak > 0 else "📚 *My Learning*"
            # Exclude items already in top 5
            candidate = next((q for q in queue if q["item_id"] not in top_5_ids), None)
            if candidate:
                q_title = escape_markdown(candidate["title"].strip())
                q_url = candidate["url"].strip()
                lines.append(f"{streak_prefix} \\| Up next: [{q_title}]({q_url})")
            elif streak > 0:
                lines.append(streak_prefix)
            lines.append("")
    except Exception as exc:
        logger.debug("digest_learning_info_skipped err=%s", exc)

    return "\n".join(lines), [r for _, r, _, _ in top_5]


async def send_telegram_digest(db: "aiosqlite.Connection") -> bool:
    """
    Fetch top 5 items by feed score and send digest to Telegram.
    Returns True if sent, False if skipped or failed.
    Protected by cross-process ProcessFileLock.
    """
    from app.locks import ProcessFileLock
    file_lock = ProcessFileLock("data/digest.lock")
    if not file_lock.acquire():
        logger.warning("telegram_digest_skip_locked — another process is sending the digest")
        return False

    try:
        # Run watchdog check during daily digest
        from app.pipeline.watchdog import check_pipeline_watchdog
        try:
            await check_pipeline_watchdog(db)
        except Exception as exc:
            logger.warning("watchdog_check_error in digest err=%s", exc)

        token = settings.telegram_bot_token
        chat_id = settings.telegram_chat_id

        if not token or not chat_id:
            logger.debug("telegram_digest_skipped — telegram_bot_token or telegram_chat_id unset")
            return False

        message_text, top_5 = await build_telegram_digest_content(db)
        if not top_5 or not message_text:
            logger.info("telegram_digest_skipped — no items in database within 7-day window")
            return False
        telegram_url = f"https://api.telegram.org/bot{token}/sendMessage"

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                telegram_url,
                json={
                    "chat_id": chat_id,
                    "text": message_text,
                    "parse_mode": "Markdown",
                    "disable_web_page_preview": False,
                },
            )
            if resp.status_code == 200:
                await mark_items_as_digested(db, [r["id"] for r in top_5])
                logger.info("telegram_digest_sent items_count=%d", len(top_5))
                return True
            else:
                logger.warning(
                    "telegram_digest_failed status=%d body=%s",
                    resp.status_code,
                    resp.text,
                )
                return False
    except Exception as exc:
        logger.warning("telegram_digest_error err=%s", exc)
        return False
    finally:
        file_lock.release()
