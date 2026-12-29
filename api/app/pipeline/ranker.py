"""
Feed ranker — calculates personalized feed scores and matches interest keywords.

Formula:
  feed_score = w_importance * importance_norm + w_interest * interest_match + w_recency * recency_score
Where:
  - importance_norm: importance_score normalized against category max score
  - interest_match: 1.0 if matched interest keywords present, else 0.0
  - recency_score: exponential decay with 48h half-life: exp(-ln(2)/48 * hours_old)
"""
from __future__ import annotations

import math
import re
from datetime import datetime, timezone
from typing import Any

from app.config import settings


_COMPILED_KEYWORDS_REGEXES: list[tuple[str, re.Pattern[str]]] | None = None


def _get_compiled_keywords_regexes() -> list[tuple[str, re.Pattern[str]]]:
    global _COMPILED_KEYWORDS_REGEXES
    if _COMPILED_KEYWORDS_REGEXES is None:
        new_compiled = []
        for kw in settings.interest_keywords:
            kw_clean = re.sub(r"[-_,\.:;/\\]", " ", kw.lower())
            pattern = r"\b" + re.escape(kw_clean) + r"\b"
            new_compiled.append((kw, re.compile(pattern)))
        _COMPILED_KEYWORDS_REGEXES = new_compiled
    return _COMPILED_KEYWORDS_REGEXES


def extract_matched_keywords(text: str) -> list[str]:
    """Find interest keywords present in text using normalized word boundaries."""
    if not text:
        return []
    text_clean = re.sub(r"[-_,\.:;/\\]", " ", text.lower())
    matched: list[str] = []

    # ⚡ Bolt: Use precompiled regex patterns from global cache
    for kw, compiled_pattern in _get_compiled_keywords_regexes():
        if compiled_pattern.search(text_clean):
            matched.append(kw)
    return matched


def parse_published_datetime(published_at_str: str | None) -> datetime:
    """Parse ISO published_at string to UTC datetime. Defaults to now if invalid/missing."""
    if not published_at_str:
        return datetime.now(timezone.utc)
    try:
        dt = datetime.fromisoformat(published_at_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return datetime.now(timezone.utc)


def compute_feed_score(
    importance_score: int,
    category: str,
    text_for_keywords: str,
    published_at_str: str | None,
    now_dt: datetime | None = None,
    category_max_score: int = 100,
    is_hn: bool = False,
) -> tuple[float, list[str]]:
    """
    Calculate feed score and return (score, matched_keywords).
    Importance is normalized strictly against 100.0 (never all-time maxima).
    For Hacker News items (is_hn=True), importance_score is strictly capped at hn_importance_cap (50),
    ensuring the maximum possible feed score cannot exceed 0.70.
    """
    if now_dt is None:
        now_dt = datetime.now(timezone.utc)

    if is_hn:
        importance_score = min(importance_score, getattr(settings, "hn_importance_cap", 50))

    # 1. Importance (normalized against 100)
    importance_norm = min(importance_score / 100.0, 1.0)

    # 2. Interest match
    matched_kws = extract_matched_keywords(text_for_keywords)
    interest_match = 1.0 if matched_kws else 0.0

    # 3. Recency (exponential decay)
    pub_dt = parse_published_datetime(published_at_str)
    hours_old = max(0.0, (now_dt - pub_dt).total_seconds() / 3600.0)
    decay_constant = math.log(2.0) / settings.recency_half_life_hours
    recency_score = math.exp(-decay_constant * hours_old)

    # Weighted sum
    w_imp = settings.feed_score_weight_importance
    w_int = settings.feed_score_weight_interest
    w_rec = settings.feed_score_weight_recency

    raw_score = w_imp * importance_norm + w_int * interest_match + w_rec * recency_score
    if is_hn:
        raw_score = min(raw_score, 0.70)
    return round(raw_score, 4), matched_kws


def is_hn_source(
    source_name: str | None = None,
    source_type: str | None = None,
    url: str | None = None,
    external_id: str | None = None,
) -> bool:
    """Return True if source or item is from Hacker News."""
    s_name = (source_name or "").lower()
    s_type = (source_type or "").lower()
    u = (url or "").lower()
    ext = (external_id or "").lower()
    return (
        s_type == "hackernews"
        or "hacker news" in s_name
        or "hackernews" in s_name
        or "news.ycombinator.com" in u
        or ext.startswith("hn:")
    )


def apply_category_and_score_rules(
    url: str | None,
    source_name: str | None,
    source_type: str | None,
    title: str,
    excerpt: str | None,
    category: str,
    importance_score: int,
    external_id: str | None = None,
) -> tuple[str, int]:
    """
    Apply global category and importance rules:
      - GitHub release => "tool"
      - HF Daily Papers and arXiv => "paper"
      - Hacker News => "news" (importance capped at settings.hn_importance_cap)
      - arXiv importance capped at 60 unless interest keywords match.
    """
    url_lower = (url or "").lower()
    source_lower = (source_name or "").lower()
    stype_lower = (source_type or "").lower()

    if stype_lower == "github" or "github.com" in url_lower:
        category = "tool"
    elif stype_lower in ("huggingface", "arxiv") or "arxiv.org" in url_lower or "huggingface.co/papers" in url_lower:
        category = "paper"
    # Hacker News importance score capping rule
    is_hn = is_hn_source(source_name, source_type, url, external_id)
    if is_hn:
        category = "news"
        hn_cap = getattr(settings, "hn_importance_cap", 50)
        importance_score = min(importance_score, hn_cap)

    # arXiv importance score capping rule
    is_arxiv = "arxiv" in url_lower or "arxiv" in source_lower
    if is_arxiv:
        category = "paper"
        text = f"{title} {excerpt or ''}"
        matched = extract_matched_keywords(text)
        if not matched:
            importance_score = min(importance_score, 60)

    return category, importance_score


def apply_arxiv_rule(
    url: str | None,
    source_name: str | None,
    title: str,
    excerpt: str | None,
    category: str,
    importance_score: int,
) -> tuple[str, int]:
    return apply_category_and_score_rules(url, source_name, None, title, excerpt, category, importance_score)

