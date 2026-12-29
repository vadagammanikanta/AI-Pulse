"""
GitHub Releases Ingester — fetches releases for configured repositories.

Supports unauthenticated REST API / Atom feed or optional GITHUB_TOKEN.
Category is automatically forced to "tool" by category rules.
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

logger = logging.getLogger(__name__)

DEFAULT_REPOS = [
    "vllm-project/vllm",
    "ollama/ollama",
    "langchain-ai/langchain",
    "huggingface/transformers",
    "modelcontextprotocol/servers",
]

_EXCERPT_MAX = 500
_TIMEOUT = httpx.Timeout(10.0)


def _clean_markdown_to_excerpt(text: str) -> str:
    """Clean markdown text to plain text excerpt ≤ 500 chars."""
    if not text:
        return ""
    # Strip HTML tags
    text = re.sub(r"<[^>]+>", " ", text)
    # Strip markdown headers, links, bold, code blocks
    text = re.sub(r"```[\s\S]*?```", " ", text)
    text = re.sub(r"`[^`]+`", " ", text)
    text = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", text)
    text = re.sub(r"[#*_\-\\`]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()[:_EXCERPT_MAX]


class GitHubReleaseIngester(BaseIngester):
    def __init__(self, source: Source) -> None:
        super().__init__(source)
        cfg = source.config
        self.repos: list[str] = cfg.get("repos", DEFAULT_REPOS)

    async def fetch(self) -> list[IngestedItem]:
        logger.info("github_fetch source=%r repos=%d", self.source.name, len(self.repos))
        items: list[IngestedItem] = []

        for repo in self.repos:
            try:
                repo_items = await self._fetch_repo_releases(repo)
                items.extend(repo_items)
            except Exception as exc:
                logger.error("github_fetch_repo_failed repo=%r err=%s", repo, exc)

        logger.info("github_fetched source=%r count=%d", self.source.name, len(items))
        return items

    async def _fetch_repo_releases(self, repo: str) -> list[IngestedItem]:
        api_url = f"https://api.github.com/repos/{repo}/releases"
        if not can_fetch_url(api_url):
            logger.warning("github_robots_disallowed url=%s", api_url)
            return []

        headers = make_http_headers()
        headers["Accept"] = "application/vnd.github.v3+json"
        if settings.github_token:
            headers["Authorization"] = f"Bearer {settings.github_token}"

        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.get(api_url, headers=headers)

        if resp.status_code == 304:
            return []
        if resp.status_code == 404:
            logger.warning("github_repo_not_found repo=%s", repo)
            return []

        resp.raise_for_status()
        data = resp.json()
        if not isinstance(data, list):
            return []

        items: list[IngestedItem] = []
        for rel in data[:5]:  # top 5 latest releases per repo
            rel_id = str(rel.get("id") or rel.get("tag_name") or "unknown")
            tag = rel.get("tag_name") or rel.get("name") or "release"
            title = f"{repo} {tag}"
            url = rel.get("html_url") or f"https://github.com/{repo}/releases/tag/{tag}"
            published_at = rel.get("published_at") or rel.get("created_at")
            body = rel.get("body", "")
            excerpt = _clean_markdown_to_excerpt(body)

            items.append(
                IngestedItem(
                    external_id=f"github:{repo}:{rel_id}",
                    title=title,
                    url=url,
                    excerpt=excerpt if excerpt else None,
                    author=rel.get("author", {}).get("login") or repo.split("/")[0],
                    published_at=published_at,
                )
            )
        return items
