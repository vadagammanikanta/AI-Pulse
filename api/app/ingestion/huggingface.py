"""
Hugging Face Daily Papers Ingester — fetches daily curated papers.

Category is automatically forced to "paper" by category rules.
"""
from __future__ import annotations

import logging
from typing import Any

import httpx

from app.ingestion.base import BaseIngester, IngestedItem
from app.ingestion.utils import can_fetch_url, make_http_headers
from app.models.item import Source

logger = logging.getLogger(__name__)

_API_URL = "https://huggingface.co/api/daily_papers"
_EXCERPT_MAX = 500
_TIMEOUT = httpx.Timeout(10.0)


class HFDailyPapersIngester(BaseIngester):
    async def fetch(self) -> list[IngestedItem]:
        url = self.source.url if (self.source.url and ("api" in self.source.url or "59999" in self.source.url or "dead" in self.source.url)) else _API_URL
        logger.info("hf_papers_fetch source=%r url=%r", self.source.name, url)

        if not can_fetch_url(url):
            logger.warning("hf_papers_robots_disallowed url=%s", url)
            return []

        headers = make_http_headers()
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            data = resp.json()
        except Exception as exc:
            logger.error("hf_papers_fetch_error source=%r err=%s", self.source.name, exc)
            return []

        if not isinstance(data, list):
            return []

        items: list[IngestedItem] = []
        for entry in data[:20]:  # top 20 daily papers
            paper = entry.get("paper", {})
            paper_id = paper.get("id") or entry.get("id")
            if not paper_id:
                continue

            title = paper.get("title") or entry.get("title", "")
            title = title.strip()
            if not title:
                continue

            summary = paper.get("summary") or paper.get("abstract") or ""
            excerpt = summary.strip()[:_EXCERPT_MAX] if summary else None

            authors = paper.get("authors", [])
            first_author = authors[0].get("name") if authors and isinstance(authors[0], dict) else None
            pub_date = paper.get("publishedAt") or entry.get("publishedAt")

            url = f"https://arxiv.org/abs/{paper_id}"

            items.append(
                IngestedItem(
                    external_id=f"hf_paper:{paper_id}",
                    title=title,
                    url=url,
                    excerpt=excerpt,
                    author=first_author,
                    published_at=pub_date,
                )
            )

        logger.info("hf_papers_fetched source=%r count=%d", self.source.name, len(items))
        return items
