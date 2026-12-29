import pytest
import aiosqlite
from datetime import datetime, timezone, timedelta
from app.config import settings
from app.pipeline.ranker import apply_category_and_score_rules, extract_matched_keywords, compute_feed_score
from app.learning.queue import get_learning_queue
from app.notifications.telegram import build_telegram_digest_content
from app.learning.skill_classifier import heuristic_classify_item, AREA_DEFINITIONS


def test_hn_importance_cap_and_category():
    cat, score = apply_category_and_score_rules(
        url="https://news.ycombinator.com/item?id=123",
        source_name="Hacker News AI",
        source_type="hackernews",
        title="High scoring HN post",
        excerpt="An interesting discussion about LLMs",
        category="tool",
        importance_score=85,
    )
    assert cat == "news"
    assert score <= settings.hn_importance_cap
    assert score == 50


def test_skill_area_definitions_complete():
    assert len(AREA_DEFINITIONS) >= 22
    for area in settings.skill_areas:
        assert area in AREA_DEFINITIONS
        assert len(AREA_DEFINITIONS[area]) > 10


def test_heuristic_classify_no_agentic_spillover():
    # A generic developer tool / CLI library should NOT go to Agentic
    area = heuristic_classify_item(
        title="FastAPI CLI Developer Toolkit v2.0",
        skill_gained="",
        key_idea="CLI tool for running local servers",
        category="tool"
    )
    assert area == "AI Tooling & Developer Infra"
    assert area != "Agentic Systems & Tool Use"


@pytest.mark.asyncio
async def test_queue_hard_recency_window_and_fallback(db: aiosqlite.Connection):
    # Insert dummy source first
    await db.execute(
        "INSERT INTO sources (id, name, type, url) VALUES (1, 'Test Source', 'rss', 'https://example.com')"
    )

    # Insert older item (>30 days) and recent item (<30 days)
    now_dt = datetime.now(timezone.utc)
    old_dt = (now_dt - timedelta(days=45)).isoformat()
    recent_dt = (now_dt - timedelta(days=5)).isoformat()

    await db.execute(
        """
        INSERT INTO items (source_id, title, url, category, importance_score, published_at, archived)
        VALUES (1, 'Old Item', 'https://example.com/old', 'paper', 95, ?, 1)
        """,
        (old_dt,),
    )
    await db.execute(
        """
        INSERT INTO items (source_id, title, url, category, importance_score, published_at, archived)
        VALUES (1, 'Recent Item 1', 'https://example.com/recent1', 'tool', 80, ?, 0)
        """,
        (recent_dt,),
    )
    await db.commit()

    # With fewer than 3 recent items, fallback should include old item with explicit note
    queue = await get_learning_queue(db, limit=5)
    assert len(queue) >= 2
    old_q = next((q for q in queue if q["title"] == "Old Item"), None)
    assert old_q is not None
    assert "Backlog recommendation" in old_q["recommendation_reason"]
    assert "older than 30 days" in old_q["recommendation_reason"]


def test_hn_feed_score_max_cap():
    """With cap 50 the max feed score must be 0.70; assert an HN item can never exceed it."""
    now_dt = datetime.now(timezone.utc)
    pub_str = now_dt.isoformat()

    # Even with max importance 100, matching interest keywords, and fresh recency (1.0)
    score, matched = compute_feed_score(
        importance_score=100,
        category="news",
        text_for_keywords="Qwen Speculative Decoding on consumer GPU",
        published_at_str=pub_str,
        now_dt=now_dt,
        is_hn=True,
    )
    assert score <= 0.70
    assert score == 0.70


@pytest.mark.asyncio
async def test_hn_point_threshold_in_digest(db: aiosqlite.Connection):
    """HN items enter digest only if points >= hn_digest_min_points (100)."""
    await db.execute(
        "INSERT INTO sources (id, name, type, url) VALUES (1, 'Hacker News AI', 'api', 'https://news.ycombinator.com')"
    )
    now_dt = datetime.now(timezone.utc).isoformat()

    # Raw item 1: 45 points (< 100 threshold)
    await db.execute(
        """
        INSERT INTO raw_items (id, source_id, external_id, title, url, excerpt, status)
        VALUES (101, 1, 'hn:101', 'Agent Framework v1', 'https://example.com/hn1', 'Hacker News story with 45 points and 10 comments.', 'processed')
        """
    )
    await db.execute(
        """
        INSERT INTO items (id, raw_item_id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
        VALUES (101, 101, 1, 'Agent Framework v1', 'https://example.com/hn1', 'news', 50, ?, 0, 'Useful tool')
        """,
        (now_dt,),
    )

    # Raw item 2: 150 points (>= 100 threshold)
    await db.execute(
        """
        INSERT INTO raw_items (id, source_id, external_id, title, url, excerpt, status)
        VALUES (102, 1, 'hn:102', 'Agent Framework v2', 'https://example.com/hn2', 'Hacker News story with 150 points and 80 comments.', 'processed')
        """
    )
    await db.execute(
        """
        INSERT INTO items (id, raw_item_id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
        VALUES (102, 102, 1, 'Agent Framework v2', 'https://example.com/hn2', 'news', 50, ?, 0, 'Great improvements')
        """,
        (now_dt,),
    )
    await db.commit()

    text, items = await build_telegram_digest_content(db)
    item_ids = [it["id"] for it in items]

    # Item 101 (<100 points) excluded
    assert 101 not in item_ids
    # Item 102 (>=100 points) included
    assert 102 in item_ids
    assert "HN points: 150" in text
    # New wording: title-based claim, not LLM-generated why_it_matters
    assert "The poster claims: Agent Framework v2. Unverified." in text


@pytest.mark.asyncio
async def test_digest_preview_streak_and_up_next_exclusion(db: aiosqlite.Connection):
    """Digest preview with 1 completed lesson shows streak line and excludes 'Up next' from top 5."""
    await db.execute("INSERT INTO sources (id, name, type, url) VALUES (1, 'Test Source 1', 'rss', 'https://example1.com')")
    await db.execute("INSERT INTO sources (id, name, type, url) VALUES (2, 'Test Source 2', 'rss', 'https://example2.com')")
    now_dt = datetime.now(timezone.utc)

    # Insert 6 items within 7-day window across 2 sources and categories to satisfy diversity rules
    # Items 1, 2, 3: source 1 (categories: tool, paper, news)
    # Items 4, 5, 6: source 2 (categories: tool, paper, news)
    cats = ["tool", "paper", "news", "tool", "paper", "news"]
    for idx in range(1, 7):
        src_id = 1 if idx <= 3 else 2
        pub_dt = (now_dt - timedelta(hours=idx)).isoformat()
        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Test reason')
            """,
            (idx, src_id, f"Item {idx}", f"https://example.com/item{idx}", cats[idx - 1], 90 - idx, pub_dt),
        )

    # Mark Item 1 as completed today in learning_progress
    completed_dt = now_dt.isoformat()
    await db.execute(
        "INSERT INTO learning_progress (item_id, status, completed_at) VALUES (1, 'done', ?)",
        (completed_dt,),
    )
    await db.commit()

    text, items = await build_telegram_digest_content(db)
    top_5_ids = {it["id"] for it in items}

    # Verify top 5 items are returned
    assert len(top_5_ids) == 5

    # Verify streak line exists in text
    assert "🔥 *1-day streak*" in text
    assert "Up next:" in text

    # Extract the URL of the 'Up next' item from the text and verify it is NOT in top 5
    import re
    match = re.search(r"Up next: \[([^\]]+)\]\((https?://[^\)]+)\)", text)
    assert match is not None
    up_next_url = match.group(2)
    # The up next item must be item 6 (which didn't fit into the top 5!)
    assert up_next_url == "https://example.com/item6"
    assert 6 not in top_5_ids


@pytest.mark.asyncio
async def test_skill_classifier_misordered_response(db: aiosqlite.Connection):
    """Classifier handles responses keyed by item id even if misordered, and rejects ID mismatches."""
    from app.learning.skill_classifier import classify_and_assign_skill_areas

    items = [
        {"id": 10, "title": "Advanced RAG Retriever", "key_idea": "Dense embedding index", "skill_gained": "rag indexing"},
        {"id": 20, "title": "Running Llama locally with Ollama", "key_idea": "Edge deployment with llama.cpp", "skill_gained": "local model execution"},
        {"id": 30, "title": "Vision Transformer Analysis", "key_idea": "VLM cross-attention", "skill_gained": "multimodal processing"},
    ]

    class MisorderedMockProvider:
        name = "mock_misordered"
        async def complete(self, prompt: str) -> tuple[str, int, int]:
            # IDs returned intentionally out of order: 30, 10, 20
            payload = {
                "30": "Vision & Multimodal AI",
                "10": "RAG & Information Retrieval",
                "20": "Local Models & Edge AI",
            }
            import json
            return json.dumps(payload), 100, 30

    res = await classify_and_assign_skill_areas(
        items,
        db,
        batch_size=20,
        force_refresh=True,
        providers_override=[MisorderedMockProvider()],
    )

    # Keyed by item id correctly regardless of order
    assert res[10] == "RAG & Information Retrieval"
    assert res[20] == "Local Models & Edge AI"
    assert res[30] == "Vision & Multimodal AI"

    # Test rejection of mismatched IDs
    class MismatchedIdsMockProvider:
        name = "mock_mismatched"
        async def complete(self, prompt: str) -> tuple[str, int, int]:
            # Missing ID 30, includes unknown ID 999
            payload = {
                "10": "RAG & Information Retrieval",
                "20": "Local Models & Edge AI",
                "999": "AI Tooling & Developer Infra",
            }
            import json
            return json.dumps(payload), 100, 30

    # Because IDs don't match, provider response is rejected and falls back to heuristic matching
    res_mismatched = await classify_and_assign_skill_areas(
        items,
        db,
        batch_size=20,
        force_refresh=True,
        providers_override=[MismatchedIdsMockProvider()],
    )
    # Heuristics classify them accurately
    assert res_mismatched[10] == "RAG & Information Retrieval"
    assert res_mismatched[20] == "Local Models & Edge AI"
    assert res_mismatched[30] == "Vision & Multimodal AI"


@pytest.mark.asyncio
async def test_digest_diversity_and_no_repeats(db: aiosqlite.Connection):
    """
    Digest enforces:
      - Max 2 per category
      - At most 3 from any one source
      - At least 1 tool if exists in 14 days
      - Never repeats across consecutive digests once marked digested_at
    """
    from app.notifications.telegram import mark_items_as_digested

    # Sources
    await db.execute("INSERT INTO sources (id, name, type, url) VALUES (1, 'Source Alpha', 'rss', 'https://alpha.com')")
    await db.execute("INSERT INTO sources (id, name, type, url) VALUES (2, 'Source Beta', 'rss', 'https://beta.com')")

    now_dt = datetime.now(timezone.utc)

    # Insert 12 items: 5 paper, 5 news, 2 tool
    # Papers (source 1)
    for i in range(1, 6):
        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
            VALUES (?, 1, ?, ?, 'paper', ?, ?, 0, 'Paper explanation')
            """,
            (i, f"Paper {i}", f"https://example.com/p{i}", 90 - i, (now_dt - timedelta(hours=i)).isoformat()),
        )
    # News (source 2)
    for i in range(6, 11):
        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
            VALUES (?, 2, ?, ?, 'news', ?, ?, 0, 'News explanation')
            """,
            (i, f"News {i}", f"https://example.com/n{i}", 85 - i, (now_dt - timedelta(hours=i)).isoformat()),
        )
    # Tools (source 1 & 2, within 14 days)
    await db.execute(
        """
        INSERT INTO items (id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
        VALUES (11, 1, 'Tool Alpha', 'https://example.com/t1', 'tool', 70, ?, 0, 'Tool 1 explanation')
        """,
        ((now_dt - timedelta(days=8)).isoformat(),),
    )
    await db.execute(
        """
        INSERT INTO items (id, source_id, title, url, category, importance_score, published_at, archived, why_it_matters)
        VALUES (12, 2, 'Tool Beta', 'https://example.com/t2', 'tool', 65, ?, 0, 'Tool 2 explanation')
        """,
        ((now_dt - timedelta(days=3)).isoformat(),),
    )
    await db.commit()

    # --- DIGEST RUN 1 ---
    text1, items1 = await build_telegram_digest_content(db)
    ids1 = [it["id"] for it in items1]
    assert len(ids1) == 5

    # Check diversity rules on Run 1
    cat_counts1 = {}
    src_counts1 = {}
    for it in items1:
        cat_counts1[it["category"]] = cat_counts1.get(it["category"], 0) + 1
        src_counts1[it["source_id"]] = src_counts1.get(it["source_id"], 0) + 1

    assert cat_counts1.get("paper", 0) <= 2
    assert cat_counts1.get("news", 0) <= 2
    assert cat_counts1.get("tool", 0) >= 1  # Mandatory tool rule!
    for src_id, count in src_counts1.items():
        assert count <= 3  # Max 3 per source!

    # Simulate real dispatch marking items as digested
    await mark_items_as_digested(db, ids1)

    # --- DIGEST RUN 2 ---
    text2, items2 = await build_telegram_digest_content(db)
    ids2 = [it["id"] for it in items2]
    assert len(ids2) == 5

    # PROVE NO REPEATS: Intersection between Run 1 and Run 2 MUST be empty
    overlap = set(ids1).intersection(set(ids2))
    assert len(overlap) == 0, f"Found repeated items in digest: {overlap}"

    # Check diversity rules on Run 2
    cat_counts2 = {}
    src_counts2 = {}
    for it in items2:
        cat_counts2[it["category"]] = cat_counts2.get(it["category"], 0) + 1
        src_counts2[it["source_id"]] = src_counts2.get(it["source_id"], 0) + 1

    assert cat_counts2.get("paper", 0) <= 2
    assert cat_counts2.get("news", 0) <= 2
    assert cat_counts2.get("tool", 0) >= 1
    for src_id, count in src_counts2.items():
        assert count <= 3



@pytest.mark.asyncio
async def test_digest_graceful_degradation_fewer_than_5(db: aiosqlite.Connection):
    """
    When fewer than 5 fresh undigested items exist, the digest sends whatever
    is available (even 1–3 items) and NEVER reaches back for already-digested items.
    """
    from app.notifications.telegram import mark_items_as_digested

    # Two sources so the source-cap (max 3/source) doesn't block 5 items
    await db.execute(
        "INSERT INTO sources (id, name, type, url) VALUES (1, 'Source A', 'rss', 'https://sourcea.com')"
    )
    await db.execute(
        "INSERT INTO sources (id, name, type, url) VALUES (2, 'Source B', 'rss', 'https://sourceb.com')"
    )
    now_dt = datetime.now(timezone.utc)

    # 5 items: 2 from source 1 (paper, news) + 3 from source 2 (tool, paper, news)
    # Diversity rules: max 2 paper, max 2 news, ≥1 tool, max 3/source → exactly 5 pass
    items_cfg = [
        (1, 1, "paper", 90),
        (2, 1, "news",  88),
        (3, 2, "tool",  86),
        (4, 2, "paper", 84),
        (5, 2, "news",  82),
    ]
    for item_id, src_id, cat, score in items_cfg:
        pub_dt = (now_dt - timedelta(hours=item_id)).isoformat()
        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, importance_score,
                               published_at, archived, why_it_matters)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Explanation')
            """,
            (item_id, src_id, f"Item {item_id}", f"https://example.com/item{item_id}", cat, score, pub_dt),
        )
    await db.commit()

    # Run 1: must get exactly 5 items (diversity caps satisfied)
    text1, items1 = await build_telegram_digest_content(db)
    ids1 = [it["id"] for it in items1]
    assert len(ids1) == 5, f"Expected 5 items in Run 1, got {len(ids1)}: {ids1}"

    # Mark all 5 as digested
    await mark_items_as_digested(db, ids1)

    # Insert only 2 new fresh items (both 'news', source 1 → diversity-relaxed on tiny pool)
    for i in range(6, 8):
        pub_dt = (now_dt - timedelta(minutes=i * 10)).isoformat()
        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, importance_score,
                               published_at, archived, why_it_matters)
            VALUES (?, 1, ?, ?, 'news', 75, ?, 0, 'New item reason')
            """,
            (i, f"New Item {i}", f"https://example.com/new{i}", pub_dt),
        )
    await db.commit()

    # Run 2: only 2 fresh items — must return 2, NOT reach back for already-digested items
    text2, items2 = await build_telegram_digest_content(db)
    ids2 = [it["id"] for it in items2]

    # Must not include the already-digested items (1–5)
    assert set(ids2).isdisjoint(set(ids1)), f"Digest reached back for old items: {set(ids2) & set(ids1)}"

    # Must send the 2 new items (not 0, not 5)
    assert len(ids2) == 2
    assert 6 in ids2
    assert 7 in ids2

    # Run 3: mark those 2 as digested, no new items → digest returns empty
    await mark_items_as_digested(db, ids2)
    text3, items3 = await build_telegram_digest_content(db)
    assert items3 == [], "Digest must return empty when no fresh undigested items exist"
    assert text3 == ""


@pytest.mark.asyncio
async def test_skill_area_source_tracking(db: aiosqlite.Connection):
    """
    classify_and_assign_skill_areas writes skill_area_source='llm' for
    LLM-classified items and 'heuristic' when the LLM batch fails.
    """
    from app.learning.skill_classifier import classify_and_assign_skill_areas

    await db.execute(
        "INSERT INTO sources (id, name, type, url) VALUES (1, 'Test', 'rss', 'https://example.com')"
    )
    # Two items with unambiguous heuristic keywords
    await db.execute(
        """INSERT INTO items (id, source_id, title, url, category, importance_score)
           VALUES (501, 1, 'LoRA Fine-tuning Guide', 'https://example.com/lora', 'paper', 70)"""
    )
    await db.execute(
        """INSERT INTO items (id, source_id, title, url, category, importance_score)
           VALUES (502, 1, 'Benchmark Arena Evaluation', 'https://example.com/bench', 'paper', 65)"""
    )
    await db.commit()

    items = [
        {"id": 501, "title": "LoRA Fine-tuning Guide", "skill_gained": "LoRA fine-tuning", "key_idea": "", "category": "paper"},
        {"id": 502, "title": "Benchmark Arena Evaluation", "skill_gained": "model evaluation", "key_idea": "", "category": "paper"},
    ]

    # --- Case 1: LLM succeeds — source should be 'llm' ---
    class GoodMockProvider:
        name = "mock_good"
        async def complete(self, prompt: str) -> tuple[str, int, int]:
            import json
            return json.dumps({"501": "Fine-Tuning & Adaptation", "502": "Model Evaluation & Benchmarking"}), 50, 10

    res = await classify_and_assign_skill_areas(
        items, db, batch_size=20, force_refresh=True, providers_override=[GoodMockProvider()]
    )
    assert res[501] == "Fine-Tuning & Adaptation"
    assert res[502] == "Model Evaluation & Benchmarking"

    async with db.execute("SELECT skill_area_source FROM items WHERE id = 501") as cur:
        row = await cur.fetchone()
    assert row[0] == "llm", f"Expected 'llm' source, got {row[0]!r}"

    # --- Case 2: LLM fails (all providers raise) — source should be 'heuristic' ---
    class FailingMockProvider:
        name = "mock_fail"
        async def complete(self, prompt: str) -> tuple[str, int, int]:
            raise RuntimeError("LLM unavailable")

    res2 = await classify_and_assign_skill_areas(
        items, db, batch_size=20, force_refresh=True, providers_override=[FailingMockProvider()]
    )
    # Heuristic should still assign correct areas
    assert res2[501] == "Fine-Tuning & Adaptation"
    assert res2[502] == "Model Evaluation & Benchmarking"

    async with db.execute("SELECT skill_area_source FROM items WHERE id = 501") as cur:
        row2 = await cur.fetchone()
    assert row2[0] == "heuristic", f"Expected 'heuristic' source, got {row2[0]!r}"
