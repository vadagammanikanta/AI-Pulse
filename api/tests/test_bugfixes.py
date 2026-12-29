"""Regression tests for rate limiter None-limit, queue BLOB embeddings, and FTS5 sync."""
from __future__ import annotations

import numpy as np
import pytest

from app.ai.rate_limiter import RateLimiter
from app.learning.queue import _deserialize_embedding
from app.models.item import RawItem
from app.pipeline.run import _insert_item
from app.schemas.item import ItemAIOutput


@pytest.mark.asyncio
async def test_rate_limiter_allows_when_daily_limit_is_none(db):
    limiter = RateLimiter()
    allowed = await limiter.is_allowed(
        provider="groq",
        rpm_limit=10,
        daily_limit=None,
        db=db,
    )
    assert allowed is True


@pytest.mark.asyncio
async def test_rate_limiter_blocks_when_daily_limit_reached(db):
    limiter = RateLimiter()
    await limiter.record("groq", db)
    allowed = await limiter.is_allowed(
        provider="groq",
        rpm_limit=10,
        daily_limit=1,
        db=db,
    )
    assert allowed is False


def test_deserialize_embedding_unpacks_float32_bytes():
    vec = np.array([0.25, -0.5, 0.75, 1.0], dtype=np.float32)
    unpacked = _deserialize_embedding(vec.tobytes())
    assert unpacked is not None
    assert len(unpacked) == 4
    assert unpacked == pytest.approx([0.25, -0.5, 0.75, 1.0], rel=1e-6)


@pytest.mark.asyncio
async def test_insert_item_syncs_fts5_index(db):
    await db.execute(
        "INSERT INTO sources (id, name, type, url) VALUES (1, 'Test', 'rss', 'https://example.com/rss')"
    )
    await db.execute(
        "INSERT INTO raw_items (id, source_id, external_id, title, url, status) VALUES (1, 1, 'ext-1', 'UniqueQuantumToken Launch', 'https://example.com/1', 'processing')"
    )
    await db.commit()

    raw = RawItem(
        id=1,
        source_id=1,
        external_id="ext-1",
        title="UniqueQuantumToken Launch",
        url="https://example.com/1",
        excerpt="Test excerpt",
        author="Author",
        published_at="2026-12-29T00:00:00Z",
        ingested_at="2026-12-29T00:00:00Z",
        status="processing",
        pre_score=80.0,
        error_message=None,
        source_name="Test",
        source_type="rss",
    )
    output = ItemAIOutput(
        category="model",
        importance_score=80,
        importance_reason="Major release",
        what_is_new="UniqueQuantumToken was released.",
        why_it_matters="Faster inference.",
        who_should_care=["ML Engineers"],
        how_to_use="Run the CLI.",
        pro_tip="Pin versions.",
        learning_module=None,
    )
    emb = np.zeros(384, dtype=np.float32).tobytes()

    item_id = await _insert_item(raw, output, emb, db)
    async with db.execute(
        "SELECT rowid FROM items_fts WHERE items_fts MATCH 'UniqueQuantumToken'"
    ) as cur:
        row = await cur.fetchone()
    assert row is not None
    assert row[0] == item_id
