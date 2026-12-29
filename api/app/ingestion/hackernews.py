"""
Hacker News Algolia API Ingester — fetches recent AI stories exceeding points threshold.

Category is automatically forced to "news" by category rules.
"""
from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from app.config import settings
from app.ingestion.base import BaseIngester, IngestedItem
from app.ingestion.utils import can_fetch_url, make_http_headers
from app.models.item import Source
from app.pipeline.ranker import extract_matched_keywords

logger = logging.getLogger(__name__)

_EXCERPT_MAX = 500
_TIMEOUT = httpx.Timeout(10.0)


class HackerNewsIngester(BaseIngester):
    def __init__(self, source: Source) -> None:
        super().__init__(source)
        cfg = source.config
        self.min_points: int = cfg.get("min_points", settings.hn_min_points)

    async def fetch(self) -> list[IngestedItem]:
        api_url = (
            f"https://hn.algolia.com/api/v1/search_by_date?"
            f"tags=story&numericFilters=points>={self.min_points}&hitsPerPage=50"
        )
        logger.info("hn_fetch source=%r min_points=%d", self.source.name, self.min_points)

        if not can_fetch_url(api_url):
            logger.warning("hn_robots_disallowed url=%s", api_url)
            return []

        headers = make_http_headers()
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(api_url, headers=headers)
            resp.raise_for_status()
            data = resp.json()
        except Exception as exc:
            logger.error("hn_fetch_error source=%r err=%s", self.source.name, exc)
            return []

        hits = data.get("hits", [])
        if not isinstance(hits, list):
            return []

        items: list[IngestedItem] = []
        for hit in hits:
            story_id = hit.get("objectID")
            if not story_id:
                continue

            title = (hit.get("title") or "").strip()
            if not title:
                continue

            story_text = hit.get("story_text") or ""
            text_for_filter = f"{title} {story_text}"

            # Must match AI interest keywords to reduce noise
            matched = extract_matched_keywords(text_for_filter)
            if not matched:
                continue

            url = hit.get("url") or f"https://news.ycombinator.com/item?id={story_id}"
            author = hit.get("author")
            created_at = hit.get("created_at")

            excerpt_raw = story_text if story_text else f"Hacker News story with {hit.get('points', 0)} points and {hit.get('num_comments', 0)} comments."
            excerpt = re.sub(r"<[^>]+>", " ", excerpt_raw).strip()[:_EXCERPT_MAX]

            items.append(
                IngestedItem(
                    external_id=f"hn:{story_id}",
                    title=title,
                    url=url,
                    excerpt=excerpt if excerpt else None,
                    author=author,
                    published_at=created_at,
                )
            )

        logger.info("hn_fetched source=%r count=%d", self.source.name, len(items))
        return items
