"""Unit tests for GitHub, Hugging Face, Hacker News ingesters and source health."""
import pytest
import respx
import httpx
import aiosqlite
from app.database import init_db
from app.models.item import Source
from app.ingestion.github import GitHubReleaseIngester
from app.ingestion.huggingface import HFDailyPapersIngester
from app.ingestion.hackernews import HackerNewsIngester
from app.pipeline.source_health import record_source_success, record_source_failure


@pytest.fixture
def sample_github_source():
    return Source(
        id=1, name="GitHub AI Releases", type="github",
        url="https://github.com/vllm-project/vllm", feed_url=None, active=True,
        fetch_interval_minutes=360, config_json='{"repos": ["vllm-project/vllm"]}',
        source_weight=30, last_fetched_at=None, created_at="2026-10-03T00:00:00Z"
    )


@pytest.fixture
def sample_hf_source():
    return Source(
        id=2, name="Hugging Face Daily Papers", type="huggingface",
        url="https://huggingface.co/papers", feed_url=None, active=True,
        fetch_interval_minutes=360, config_json='{}',
        source_weight=25, last_fetched_at=None, created_at="2026-10-03T00:00:00Z"
    )


@pytest.fixture
def sample_hn_source():
    return Source(
        id=3, name="Hacker News AI", type="hackernews",
        url="https://news.ycombinator.com", feed_url=None, active=True,
        fetch_interval_minutes=360, config_json='{"min_points": 30}',
        source_weight=20, last_fetched_at=None, created_at="2026-10-03T00:00:00Z"
    )


@respx.mock
@pytest.mark.asyncio
async def test_github_release_ingester(sample_github_source):
    respx.get("https://api.github.com/repos/vllm-project/vllm/releases").respond(
        json=[
            {
                "id": 12345,
                "tag_name": "v0.7.0",
                "name": "v0.7.0 Release",
                "html_url": "https://github.com/vllm-project/vllm/releases/tag/v0.7.0",
                "published_at": "2026-10-03T00:00:00Z",
                "body": "### Features\n- Fast LLM inference with spec decoding",
                "author": {"login": "vllm-bot"}
            }
        ]
    )

    ingester = GitHubReleaseIngester(sample_github_source)
    items = await ingester.fetch()

    assert len(items) == 1
    assert items[0].external_id == "github:vllm-project/vllm:12345"
    assert "vllm-project/vllm" in items[0].title
    assert items[0].url == "https://github.com/vllm-project/vllm/releases/tag/v0.7.0"


@respx.mock
@pytest.mark.asyncio
async def test_hf_daily_papers_ingester(sample_hf_source):
    respx.get("https://huggingface.co/api/daily_papers").respond(
        json=[
            {
                "id": "2610.12345",
                "paper": {
                    "id": "2610.12345",
                    "title": "DeepSeek-V3 Architecture Study",
                    "summary": "We analyse the MoE architecture of DeepSeek-V3.",
                    "authors": [{"name": "DeepSeek Team"}],
                    "publishedAt": "2026-10-03T00:00:00Z"
                }
            }
        ]
    )

    ingester = HFDailyPapersIngester(sample_hf_source)
    items = await ingester.fetch()

    assert len(items) == 1
    assert items[0].external_id == "hf_paper:2610.12345"
    assert items[0].title == "DeepSeek-V3 Architecture Study"
    assert items[0].url == "https://arxiv.org/abs/2610.12345"


@respx.mock
@pytest.mark.asyncio
async def test_hacker_news_ingester(sample_hn_source):
    respx.get("https://hn.algolia.com/api/v1/search_by_date?tags=story&numericFilters=points>=30&hitsPerPage=50").respond(
        json={
            "hits": [
                {
                    "objectID": "99901",
                    "title": "Show HN: Open source vLLM deployment tool",
                    "url": "https://example.com/vllm-tool",
                    "author": "dev_user",
                    "points": 150,
                    "created_at": "2026-10-03T00:00:00Z",
                    "story_text": "We built a vllm serving tool."
                },
                {
                    "objectID": "99902",
                    "title": "Irrelevant non-AI story about cooking",
                    "url": "https://example.com/recipe",
                    "author": "chef",
                    "points": 200,
                    "created_at": "2026-10-03T00:00:00Z"
                }
            ]
        }
    )

    ingester = HackerNewsIngester(sample_hn_source)
    items = await ingester.fetch()

    assert len(items) == 1  # Only AI story matching interest keywords passed
    assert items[0].external_id == "hn:99901"
    assert items[0].title == "Show HN: Open source vLLM deployment tool"


@pytest.mark.asyncio
async def test_source_health_tracking(tmp_path):
    db_file = str(tmp_path / "health.db")
    async with aiosqlite.connect(db_file) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        source = Source(
            id=10, name="Test Source", type="rss", url="http://test.com",
            feed_url=None, active=True, fetch_interval_minutes=360, config_json='{}',
            source_weight=20, last_fetched_at=None, created_at="2026-10-03T00:00:00Z"
        )
        await db.execute(
            "INSERT INTO sources (id, name, type, url) VALUES (10, 'Test Source', 'rss', 'http://test.com')"
        )
        await db.commit()

        # Success run
        await record_source_success(10, 5, db)
        async with db.execute("SELECT * FROM source_health WHERE source_id = 10") as cur:
            row = await cur.fetchone()
            assert row["health_status"] == "healthy"
            assert row["last_item_count"] == 5
            assert row["consecutive_empty_runs"] == 0

        # Failure 1
        await record_source_failure(source, "Fetch error 1", db)
        # Failure 2
        await record_source_failure(source, "Fetch error 2", db)
        async with db.execute("SELECT health_status, consecutive_empty_runs FROM source_health WHERE source_id = 10") as cur:
            row = await cur.fetchone()
            assert row["health_status"] == "healthy"
            assert row["consecutive_empty_runs"] == 2

        # Failure 3 -> marks unhealthy
        await record_source_failure(source, "Fetch error 3", db)
        async with db.execute("SELECT health_status, consecutive_empty_runs FROM source_health WHERE source_id = 10") as cur:
            row = await cur.fetchone()
            assert row["health_status"] == "unhealthy"
            assert row["consecutive_empty_runs"] == 3


@pytest.mark.asyncio
async def test_never_succeeded_weekday_only_source_on_weekend(tmp_path):
    from unittest.mock import patch
    from datetime import datetime, timezone

    db_file = str(tmp_path / "health_weekend.db")
    async with aiosqlite.connect(db_file) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        arxiv_source = Source(
            id=2, name="arXiv cs.AI", type="arxiv", url="https://arxiv.org/list/cs.AI/recent",
            feed_url="https://rss.arxiv.org/rss/cs.AI", active=True, fetch_interval_minutes=360,
            config_json='{}', source_weight=25, last_fetched_at=None, created_at="2026-10-03T00:00:00Z"
        )
        await db.execute(
            "INSERT INTO sources (id, name, type, url, feed_url) VALUES (2, 'arXiv cs.AI', 'arxiv', 'https://arxiv.org/list/cs.AI/recent', 'https://rss.arxiv.org/rss/cs.AI')"
        )
        await db.commit()

        # Mock Saturday (2026-10-03 is Saturday, weekday = 5)
        mock_saturday = datetime(2026, 10, 3, 12, 0, 0, tzinfo=timezone.utc)
        class MockDatetime:
            @classmethod
            def now(cls, tz=None):
                return mock_saturday
            @classmethod
            def fromisoformat(cls, date_string):
                return datetime.fromisoformat(date_string)

        with patch("app.pipeline.source_health.datetime", MockDatetime):
            # Run failure 5 times on weekend with "Zero items fetched" and last_success_at = NULL
            for _ in range(5):
                await record_source_failure(arxiv_source, "Zero items fetched", db)

        async with db.execute("SELECT health_status, consecutive_empty_runs, last_success_at FROM source_health WHERE source_id = 2") as cur:
            row = await cur.fetchone()
            assert row["last_success_at"] is None
            assert row["health_status"] == "healthy"
            assert row["consecutive_empty_runs"] == 5

