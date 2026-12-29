"""
Shared utilities for ingesters:
- User-Agent header injection
- Conditional request headers (ETag, If-Modified-Since)
- Robots.txt parsing and checking with cache & timeout
"""
from __future__ import annotations

import logging
import time
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# In-memory cache for robot parsers: domain -> (RobotFileParser, fetched_timestamp)
_ROBOTS_CACHE: dict[str, tuple[RobotFileParser, float]] = {}
_ROBOTS_CACHE_TTL = 3600.0  # 1 hour


def make_http_headers(
    etag: str | None = None,
    last_modified: str | None = None,
) -> dict[str, str]:
    """Build standard HTTP headers with User-Agent and conditional request headers."""
    headers = {"User-Agent": settings.user_agent}
    if etag:
        headers["If-None-Match"] = etag
    if last_modified:
        headers["If-Modified-Since"] = last_modified
    return headers


def can_fetch_url(url: str, user_agent: str | None = None) -> bool:
    """
    Check if robots.txt allows fetching `url` for `user_agent`.
    Fetches robots.txt if not cached. If robots.txt fails or is missing, returns True.
    """
    if not url:
        return False

    ua = user_agent or settings.user_agent
    parsed = urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        return True

    domain = f"{parsed.scheme}://{parsed.netloc}"
    now = time.time()

    if domain in _ROBOTS_CACHE:
        parser, fetched_at = _ROBOTS_CACHE[domain]
        if now - fetched_at < _ROBOTS_CACHE_TTL:
            return parser.can_fetch(ua, url)

    # Fetch robots.txt
    robots_url = f"{domain}/robots.txt"
    parser = RobotFileParser()
    parser.set_url(robots_url)

    try:
        with httpx.Client(timeout=5.0, headers={"User-Agent": ua}, follow_redirects=True) as client:
            resp = client.get(robots_url)
            if resp.status_code == 200:
                parser.parse(resp.text.splitlines())
            elif resp.status_code in (401, 403):
                # Disallow all if explicitly forbidden
                parser.parse(["User-agent: *", "Disallow: /"])
            else:
                # 404 or other status -> allow all
                parser.parse(["User-agent: *", "Allow: /"])
    except Exception as exc:
        logger.debug("robots_fetch_failed domain=%s err=%s — defaulting to allow", domain, exc)
        parser.parse(["User-agent: *", "Allow: /"])

    _ROBOTS_CACHE[domain] = (parser, now)
    return parser.can_fetch(ua, url)
