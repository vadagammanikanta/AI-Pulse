"""
Primary source text fetcher for tool grounding.

Fetches the primary source text (release notes body, README excerpt, or docs page)
for items with category="tool". Keeps text in memory only.
"""
from __future__ import annotations

import html as html_lib
import logging
import re
import httpx

from app.ingestion.utils import can_fetch_url, make_http_headers

logger = logging.getLogger(__name__)

_MAX_CHARS = 15000
_MIN_CHARS = 100
_TIMEOUT = httpx.Timeout(10.0)


def clean_html_to_text(html_content: str) -> str:
    """Strip HTML tags, scripts, styles, and normalize whitespace."""
    text = re.sub(
        r"<(script|style|svg|header|footer|nav)[^>]*>.*?</\1>",
        " ",
        html_content,
        flags=re.DOTALL | re.IGNORECASE,
    )
    text = re.sub(r"<[^>]+>", " ", text)
    text = html_lib.unescape(text)
    return " ".join(text.split())


async def fetch_primary_text(url: str | None) -> str | None:
    """
    Fetch and clean primary text for a given URL.
    Returns up to 15,000 characters or None if fetch fails / text < 100 chars.
    Memory only.
    """
    if not url or not url.startswith("http"):
        return None

    if not can_fetch_url(url):
        logger.warning("primary_fetch_robots_disallowed url=%s", url)
        return None

    try:
        headers = make_http_headers()
        async with httpx.AsyncClient(timeout=_TIMEOUT, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
        if resp.status_code != 200:
            logger.warning("primary_fetch_non_200 url=%s status=%d", url, resp.status_code)
            return None

        text = clean_html_to_text(resp.text)
        if len(text) < _MIN_CHARS:
            logger.warning("primary_fetch_too_short url=%s len=%d", url, len(text))
            return None

        logger.info("primary_fetch_success url=%s len=%d", url, len(text[:_MAX_CHARS]))
        return text[:_MAX_CHARS]
    except Exception as exc:
        logger.warning("primary_fetch_error url=%s err=%s", url, exc)
        return None
