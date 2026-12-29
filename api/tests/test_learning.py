"""Tests for My Learning module, skills normalization, streak tracking, and queue."""
import json
from datetime import date
import aiosqlite
import pytest
from httpx import AsyncClient

from app.database import init_db
from app.learning.queue import get_learning_queue
from app.learning.skills import extract_and_link_skills_for_item, get_skills_with_progress, normalize_skill
from app.learning.streak import (
    KOLKATA_TZ,
    calculate_streak,
    generate_last_7_days_activity,
    get_learning_progress_summary,
    parse_kolkata_date,
)


def test_skill_normalization():
    # 1. Punctuation and hyphens
    assert normalize_skill("fine-tuning") == "fine tuning"
    assert normalize_skill("prompt_caching!") == "prompt caching"
    assert normalize_skill("LLM evaluation.") == "llm evaluation"

    # 2. Conversational / tutorial prefixes
    assert normalize_skill("How to train LLMs") == "train llms"
    assert normalize_skill("Understanding Transformer Attention") == "transformer attention"
    assert normalize_skill("Mastering LoRA adapters") == "lora adapters"
    assert normalize_skill("Intro to LangChain") == "langchain"

    # 3. Canonical synonyms
    assert normalize_skill("llm eval") == "llm evaluation"
    assert normalize_skill("evaluating llms") == "llm evaluation"
    assert normalize_skill("prompt cache") == "prompt caching"


def test_streak_boundary_kolkata_2355_and_0005():
    # 18:25 UTC = 23:55 IST (same calendar day Oct 4)
    d_before_midnight = parse_kolkata_date("2026-10-04T18:25:00Z")
    assert d_before_midnight == date(2026, 10, 4)

    # 18:35 UTC = 00:05 IST (NEXT calendar day Oct 5 in Kolkata)
    d_after_midnight = parse_kolkata_date("2026-10-04T18:35:00Z")
    assert d_after_midnight == date(2026, 10, 5)

    # A completion at 23:55 IST and another at 00:05 IST counts as 2 consecutive days
    current, longest = calculate_streak(
        [d_before_midnight, d_after_midnight],
        reference_today=date(2026, 10, 5),
    )
    assert current == 2
    assert longest == 2


def test_streak_gap_resets():
    # Oct 1, Oct 2, Oct 3, (GAP on Oct 4), Oct 5 (today)
    dates = [
        date(2026, 10, 1),
        date(2026, 10, 2),
        date(2026, 10, 3),
        date(2026, 10, 5),
    ]
    ref_today = date(2026, 10, 5)
    current, longest = calculate_streak(dates, reference_today=ref_today)
    # Gap on Oct 4 resets current streak to 1
    assert current == 1
    assert longest == 3


def test_streak_multiple_completions_per_day():
    # 5 completions on Oct 3, 4 completions on Oct 4
    dates = [
        date(2026, 10, 3),
        date(2026, 10, 3),
        date(2026, 10, 3),
        date(2026, 10, 3),
        date(2026, 10, 3),
        date(2026, 10, 4),
        date(2026, 10, 4),
        date(2026, 10, 4),
        date(2026, 10, 4),
    ]
    ref_today = date(2026, 10, 4)
    current, longest = calculate_streak(dates, reference_today=ref_today)
    # Streak is measured in calendar days, not number of items
    assert current == 2
    assert longest == 2


def test_streak_zero_if_no_recent_activity():
    # Activity was 3 days ago, none yesterday or today
    dates = [
        date(2026, 10, 1),
        date(2026, 10, 2),
    ]
    ref_today = date(2026, 10, 5)
    current, longest = calculate_streak(dates, reference_today=ref_today)
    assert current == 0
    assert longest == 2


@pytest.mark.asyncio
async def test_queue_ranking_and_recommendations():
    async with aiosqlite.connect(":memory:") as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        # Seed 3 items with embeddings
        v1 = json.dumps([1.0, 0.0, 0.0])
        v2 = json.dumps([0.9, 0.1, 0.0])  # very similar to v1
        v3 = json.dumps([0.0, 1.0, 0.0])  # orthogonal to v1

        lm1 = json.dumps({"skill_gained": "Prompt Engineering", "next_topic": "Prompt Caching"})
        lm2 = json.dumps({"skill_gained": "Prompt Optimization", "next_topic": "Prefix Caching"})
        lm3 = json.dumps({"skill_gained": "Computer Vision", "next_topic": "Diffusion"})

        await db.execute(
            "INSERT INTO sources (id, name, type, url, feed_url) VALUES (1, 'Test Source', 'rss', 'https://example.com', 'https://example.com/rss.xml')"
        )

        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, skill_area, importance_score, embedding, learning_module_json)
            VALUES
              (1, 1, 'Item 1 - Basics', 'https://example.com/1', 'tool', 'Prompt Engineering', 80, ?, ?),
              (2, 1, 'Item 2 - Advanced', 'https://example.com/2', 'tool', 'Prompt Engineering', 75, ?, ?),
              (3, 1, 'Item 3 - Vision', 'https://example.com/3', 'model', 'Vision & Multimodal AI', 70, ?, ?)
            """,
            (v1, lm1, v2, lm2, v3, lm3),
        )
        # Mark item 1 as done
        await db.execute(
            "INSERT INTO learning_progress (item_id, status, completed_at) VALUES (1, 'done', '2026-10-04T10:00:00Z')"
        )
        await db.commit()

        queue = await get_learning_queue(db, limit=5)
        assert len(queue) == 2  # item 1 is completed, items 2 and 3 remain
        # Item 2 is semantically similar to item 1, so it should rank higher
        assert queue[0]["item_id"] == 2
        # Verify honest reason reporting
        assert "Related to" in queue[0]["recommendation_reason"] or "similarity" in queue[0]["recommendation_reason"]
        assert "similarity 0.9" in queue[0]["recommendation_reason"]
        assert queue[1]["item_id"] == 3


@pytest.mark.asyncio
async def test_queue_honest_reasons_and_next_topic_match():
    async with aiosqlite.connect(":memory:") as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        await db.execute(
            "INSERT INTO sources (id, name, type, url, feed_url) VALUES (1, 'Test Source', 'rss', 'https://example.com', 'https://example.com/rss.xml')"
        )

        lm_done = json.dumps({"skill_gained": "Prompt Design", "next_topic": "Prefix Caching"})
        lm_match = json.dumps({"skill_gained": "Prefix Caching", "next_topic": "vLLM"})
        lm_other = json.dumps({"skill_gained": "Robotics", "next_topic": "Control"})

        await db.execute(
            """
            INSERT INTO items (id, source_id, title, url, category, skill_area, importance_score, learning_module_json)
            VALUES
              (10, 1, 'Prefix Caching Tutorial', 'https://example.com/10', 'tool', 'Inference, Serving & Systems', 85, ?),
              (20, 1, 'Introduction to Robotics', 'https://example.com/20', 'paper', 'Robotics & Embodied AI', 80, ?),
              (30, 1, 'Prompt Design 101', 'https://example.com/30', 'tool', 'Prompt Engineering', 75, ?)
            """,
            (lm_match, lm_other, lm_done),
        )
        await db.execute("INSERT INTO learning_progress (item_id, status, completed_at) VALUES (30, 'done', '2026-10-04T12:00:00Z')")
        await db.commit()

        queue = await get_learning_queue(db, limit=2)
        assert len(queue) == 2
        # Item 10 matched next_topic from item 30 ("Prefix Caching")
        assert queue[0]["item_id"] == 10
        assert "Suggested next_topic after" in queue[0]["recommendation_reason"]
        assert "Prompt Design 101" in queue[0]["recommendation_reason"]


@pytest.mark.asyncio
async def test_learning_api_endpoints(client: AsyncClient, seeded_db: aiosqlite.Connection):
    # 1. Insert a test item
    await seeded_db.execute(
        """
        INSERT INTO items (id, source_id, title, url, category, skill_area, importance_score, learning_module_json)
        VALUES (101, 1, 'Test Learning Item', 'https://example.com/learn1', 'tool', 'Fine-Tuning & Adaptation', 85,
                '{"skill_gained": "Model Fine-Tuning", "next_topic": "Quantization"}')
        """
    )
    await seeded_db.commit()

    # Backfill skills for this item
    await extract_and_link_skills_for_item(101, '{"skill_gained": "Model Fine-Tuning"}', seeded_db)
    await seeded_db.commit()

    # 2. Mark complete
    res_complete = await client.post("/learning/101/complete")
    assert res_complete.status_code == 200
    data = res_complete.json()
    assert data["status"] == "done"
    assert data["completed_at"] is not None

    # 3. Update notes
    res_notes = await client.put("/learning/101/notes", json={"notes": "Key takeaway: use LoRA rank 8."})
    assert res_notes.status_code == 200
    data_notes = res_notes.json()
    assert data_notes["notes"] == "Key takeaway: use LoRA rank 8."

    # 4. Check summary
    res_summary = await client.get("/learning/summary")
    assert res_summary.status_code == 200
    summary = res_summary.json()
    assert summary["items_completed"] >= 1
    assert summary["current_streak_days"] >= 1
    assert len(summary["activity_7d"]) == 7

    # 5. Check skills (grouped by skill_area)
    res_skills = await client.get("/learning/skills")
    assert res_skills.status_code == 200
    skills = res_skills.json()
    assert len(skills) >= 1
    # Check that area exists and has completed item
    area_item = next((s for s in skills if s["skill_area"] == "Fine-Tuning & Adaptation"), None)
    assert area_item is not None
    assert area_item["completed_items"] >= 1
    assert area_item["progress_pct"] > 0

    # 6. Check queue
    res_queue = await client.get("/learning/queue")
    assert res_queue.status_code == 200
    queue = res_queue.json()
    assert isinstance(queue, list)

    # 7. Unmark complete
    res_uncomplete = await client.delete("/learning/101/complete")
    assert res_uncomplete.status_code == 200
    assert res_uncomplete.json()["status"] == "todo"
