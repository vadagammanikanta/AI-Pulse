"""
Database initialisation and dependency helpers.

Uses raw aiosqlite — no ORM.  All tables are created by init_db().
The get_db() FastAPI dependency yields a single connection per request
with WAL mode and foreign-key enforcement enabled.
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import AsyncIterator

import aiosqlite

from app.config import settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# DDL
# ---------------------------------------------------------------------------
_DDL = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA cache_size = -32000;

-- ── App config ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_config (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- ── Sources ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sources (
    id                     INTEGER PRIMARY KEY AUTOINCREMENT,
    name                   TEXT    NOT NULL,
    type                   TEXT    NOT NULL DEFAULT 'rss'
                               CHECK (type IN ('rss','github','arxiv','huggingface','blog','api')),
    url                    TEXT    NOT NULL,
    feed_url               TEXT,
    active                 INTEGER NOT NULL DEFAULT 1,
    fetch_interval_minutes INTEGER NOT NULL DEFAULT 360,
    config_json            TEXT    NOT NULL DEFAULT '{}',
    source_weight          INTEGER NOT NULL DEFAULT 20
                               CHECK (source_weight BETWEEN 0 AND 30),
    last_fetched_at        TEXT,
    created_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- ── Raw items (immutable after insert; excerpt ≤ 500 chars) ────────────────
CREATE TABLE IF NOT EXISTS raw_items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id     INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    external_id   TEXT    NOT NULL,
    title         TEXT    NOT NULL,
    url           TEXT    NOT NULL,
    excerpt       TEXT,
    author        TEXT,
    published_at  TEXT,
    ingested_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    status        TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','processing','processed',
                                        'duplicate','skipped','failed')),
    pre_score             INTEGER,
    failed_prompt_version TEXT,
    error_message         TEXT,
    attempts              INTEGER NOT NULL DEFAULT 0,
    UNIQUE (source_id, external_id)
);

CREATE INDEX IF NOT EXISTS idx_raw_status      ON raw_items(status);
CREATE INDEX IF NOT EXISTS idx_raw_ingested    ON raw_items(ingested_at DESC);
CREATE INDEX IF NOT EXISTS idx_raw_source      ON raw_items(source_id);
CREATE INDEX IF NOT EXISTS idx_raw_url         ON raw_items(url);

-- ── Source health tracking ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS source_health (
    source_id              INTEGER PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
    last_success_at        TEXT,
    last_item_count        INTEGER NOT NULL DEFAULT 0,
    last_fetched_count     INTEGER NOT NULL DEFAULT 0,
    last_new_count         INTEGER NOT NULL DEFAULT 0,
    last_deduped_count     INTEGER NOT NULL DEFAULT 0,
    last_filtered_count    INTEGER NOT NULL DEFAULT 0,
    consecutive_empty_runs INTEGER NOT NULL DEFAULT 0,
    last_error             TEXT,
    health_status          TEXT NOT NULL DEFAULT 'healthy' CHECK (health_status IN ('healthy', 'unhealthy')),
    last_warning_sent_at   TEXT,
    not_modified           INTEGER NOT NULL DEFAULT 0
);

-- ── Items (processed; summaries + metadata only, no full text) ─────────────
CREATE TABLE IF NOT EXISTS items (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    raw_item_id          INTEGER UNIQUE REFERENCES raw_items(id) ON DELETE SET NULL,
    source_id            INTEGER NOT NULL REFERENCES sources(id),
    title                TEXT    NOT NULL,
    url                  TEXT    NOT NULL,
    author               TEXT,
    published_at         TEXT,
    category             TEXT    NOT NULL DEFAULT 'news'
                             CHECK (category IN ('news','model','tool','api','paper','company')),
    importance_score     INTEGER NOT NULL DEFAULT 50
                             CHECK (importance_score BETWEEN 0 AND 100),
    importance_reason    TEXT,
    what_is_new          TEXT,
    why_it_matters       TEXT,
    who_should_care_json TEXT    NOT NULL DEFAULT '[]',
    how_to_use           TEXT,
    pro_tip              TEXT,
    learning_module_json TEXT    NOT NULL DEFAULT '{}',
    embedding            BLOB,
    embedding_model      TEXT,
    saved                INTEGER NOT NULL DEFAULT 0,
    validator_result     TEXT,
    skill_area           TEXT,
    skill_area_source    TEXT,
    archived             INTEGER NOT NULL DEFAULT 0,
    digested_at          TEXT,
    processed_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_items_category   ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_score      ON items(importance_score DESC);
CREATE INDEX IF NOT EXISTS idx_items_published  ON items(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_saved      ON items(saved) WHERE saved = 1;
CREATE INDEX IF NOT EXISTS idx_items_url        ON items(url);

-- ── LLM cache (keyed by sha256 of "title|url") ────────────────────────────
CREATE TABLE IF NOT EXISTS llm_cache (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    content_hash      TEXT    NOT NULL UNIQUE,
    provider          TEXT    NOT NULL,
    model             TEXT    NOT NULL,
    output_json       TEXT    NOT NULL,
    prompt_tokens     INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- ── LLM daily usage (persisted; all calls including retries/fallbacks) ─────
CREATE TABLE IF NOT EXISTS llm_daily_usage (
    date     TEXT    NOT NULL,
    provider TEXT    NOT NULL,
    requests INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (date, provider)
);

-- ── Chat ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chat_sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id     INTEGER NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role           TEXT    NOT NULL CHECK (role IN ('user','assistant','system')),
    content        TEXT    NOT NULL,
    citations_json TEXT    NOT NULL DEFAULT '[]',
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_chat_msg_session ON chat_messages(session_id);

-- ── Saved prompts ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS saved_prompts (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT NOT NULL,
    prompt_text  TEXT NOT NULL,
    category     TEXT NOT NULL DEFAULT 'general',
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- ── Pipeline runs ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pipeline_runs (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    finished_at         TEXT,
    items_ingested      INTEGER NOT NULL DEFAULT 0,
    items_deduped       INTEGER NOT NULL DEFAULT 0,
    items_skipped       INTEGER NOT NULL DEFAULT 0,
    items_llm_processed INTEGER NOT NULL DEFAULT 0,
    items_retried       INTEGER NOT NULL DEFAULT 0,
    filtered_items_log  TEXT    NOT NULL DEFAULT '[]',
    status              TEXT    NOT NULL DEFAULT 'running'
                            CHECK (status IN ('running','completed','failed')),
    error_message       TEXT
);

-- ── Items Full Text Search (FTS5) ──────────────────────────────────────────
CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
    title,
    what_is_new,
    why_it_matters,
    how_to_use,
    content='items',
    content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS items_ai AFTER INSERT ON items BEGIN
    INSERT INTO items_fts(rowid, title, what_is_new, why_it_matters, how_to_use)
    VALUES (new.id, new.title, new.what_is_new, new.why_it_matters, new.how_to_use);
END;

CREATE TRIGGER IF NOT EXISTS items_ad AFTER DELETE ON items BEGIN
    INSERT INTO items_fts(items_fts, rowid, title, what_is_new, why_it_matters, how_to_use)
    VALUES ('delete', old.id, old.title, old.what_is_new, old.why_it_matters, old.how_to_use);
END;

CREATE TRIGGER IF NOT EXISTS items_au AFTER UPDATE ON items BEGIN
    INSERT INTO items_fts(items_fts, rowid, title, what_is_new, why_it_matters, how_to_use)
    VALUES ('delete', old.id, old.title, old.what_is_new, old.why_it_matters, old.how_to_use);
    INSERT INTO items_fts(rowid, title, what_is_new, why_it_matters, how_to_use)
    VALUES (new.id, new.title, new.what_is_new, new.why_it_matters, new.how_to_use);
END;

-- ── Learning progress & skills (Phase 4 Part B) ────────────────────────────
CREATE TABLE IF NOT EXISTS learning_progress (
    item_id      INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
    status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done')),
    completed_at TEXT,
    notes        TEXT
);

CREATE TABLE IF NOT EXISTS skills (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS item_skills (
    item_id  INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, skill_id)
);
CREATE INDEX IF NOT EXISTS idx_item_skills_skill ON item_skills(skill_id);
CREATE INDEX IF NOT EXISTS idx_learning_status   ON learning_progress(status);
"""

_SEED_CONFIG = """
INSERT OR IGNORE INTO app_config (key, value) VALUES
    ('embedding_model', :embedding_model),
    ('embedding_dims',  :embedding_dims),
    ('llm_provider',    :llm_provider),
    ('schema_version',  '1');
"""


async def init_db(conn: aiosqlite.Connection) -> None:
    """Create all tables and seed app_config. Idempotent."""
    await conn.executescript(_DDL)

    # Migration: Add failed_prompt_version column to raw_items if missing
    try:
        await conn.execute("ALTER TABLE raw_items ADD COLUMN failed_prompt_version TEXT")
    except aiosqlite.OperationalError:
        pass  # Column already exists

    # Migration: Add attempts column to raw_items if missing
    try:
        await conn.execute("ALTER TABLE raw_items ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0")
    except aiosqlite.OperationalError:
        pass  # Column already exists

    # Migration: Add validator_result column to items if missing
    try:
        await conn.execute("ALTER TABLE items ADD COLUMN validator_result TEXT")
    except aiosqlite.OperationalError:
        pass  # Column already exists

    for col in ("last_fetched_count", "last_new_count", "last_deduped_count", "last_filtered_count", "not_modified"):
        try:
            await conn.execute(f"ALTER TABLE source_health ADD COLUMN {col} INTEGER NOT NULL DEFAULT 0")
        except aiosqlite.OperationalError:
            pass

    # Migration: Ensure learning_progress matches Phase 4 schema (has notes column)
    try:
        cursor = await conn.execute("PRAGMA table_info(learning_progress)")
        cols = {row["name"] for row in await cursor.fetchall()}
        if cols and "notes" not in cols:
            await conn.execute("DROP TABLE learning_progress")
            await conn.execute("""
                CREATE TABLE IF NOT EXISTS learning_progress (
                    item_id      INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
                    status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done')),
                    completed_at TEXT,
                    notes        TEXT
                )
            """)
            await conn.execute("CREATE INDEX IF NOT EXISTS idx_learning_status ON learning_progress(status)")
    except Exception as exc:
        logger.debug("learning_progress_migration_skipped err=%s", exc)

    # Migration: Add skill_area column to items if missing
    try:
        await conn.execute("ALTER TABLE items ADD COLUMN skill_area TEXT")
    except aiosqlite.OperationalError:
        pass  # Column already exists
    except Exception as exc:
        logger.debug("items_skill_area_migration_skipped err=%s", exc)

    try:
        await conn.execute("CREATE INDEX IF NOT EXISTS idx_items_skill_area ON items(skill_area)")
    except Exception:
        pass

    # Migration: Add archived column to items if missing
    try:
        await conn.execute("ALTER TABLE items ADD COLUMN archived INTEGER NOT NULL DEFAULT 0")
    except aiosqlite.OperationalError:
        pass  # Column already exists
    except Exception as exc:
        logger.debug("items_archived_migration_skipped err=%s", exc)

    try:
        await conn.execute("CREATE INDEX IF NOT EXISTS idx_items_archived ON items(archived)")
    except Exception:
        pass

    # Migration: Add digested_at column to items if missing
    try:
        await conn.execute("ALTER TABLE items ADD COLUMN digested_at TEXT")
    except aiosqlite.OperationalError:
        pass  # Column already exists
    except Exception as exc:
        logger.debug("items_digested_at_migration_skipped err=%s", exc)

    try:
        await conn.execute("CREATE INDEX IF NOT EXISTS idx_items_digested_at ON items(digested_at)")
    except Exception:
        pass

    # Migration: Add skill_area_source column to items if missing
    try:
        await conn.execute("ALTER TABLE items ADD COLUMN skill_area_source TEXT")
    except aiosqlite.OperationalError:
        pass  # Column already exists
    except Exception as exc:
        logger.debug("items_skill_area_source_migration_skipped err=%s", exc)

    # Migration: Mark existing older items archived=1
    try:
        cutoff = f"-{settings.max_item_age_days} days"
        await conn.execute(
            """
            UPDATE items
            SET archived = 1
            WHERE archived = 0
              AND published_at IS NOT NULL
              AND datetime(published_at) < datetime('now', ?)
            """,
            (cutoff,),
        )
    except Exception as exc:
        logger.debug("items_archive_update_skipped err=%s", exc)

    # Migration: Ensure all Hacker News items have importance_score capped at hn_importance_cap (50)
    try:
        await conn.execute(
            """
            UPDATE items
            SET importance_score = MIN(importance_score, ?)
            WHERE source_id IN (
                SELECT id FROM sources WHERE type = 'hackernews' OR LOWER(name) LIKE '%hacker news%'
            )
            OR url LIKE '%news.ycombinator.com%'
            OR raw_item_id IN (
                SELECT id FROM raw_items WHERE external_id LIKE 'hn:%'
            )
            """,
            (settings.hn_importance_cap,),
        )
    except Exception as exc:
        logger.debug("hn_importance_cap_migration_skipped err=%s", exc)

    # Migration: Populate FTS5 table for items missing from index
    try:
        await conn.execute("""
            INSERT INTO items_fts(rowid, title, what_is_new, why_it_matters, how_to_use)
            SELECT id, title, COALESCE(what_is_new, ''), COALESCE(why_it_matters, ''), COALESCE(how_to_use, '')
            FROM items
            WHERE id NOT IN (SELECT rowid FROM items_fts)
        """)
    except Exception as exc:
        logger.debug("fts_populate_skipped err=%s", exc)

    await conn.execute(
        _SEED_CONFIG,
        {
            "embedding_model": settings.embedding_model,
            "embedding_dims": str(settings.embedding_dims),
            "llm_provider": settings.llm_provider_order[0] if settings.llm_provider_order else "none",
        },
    )
    await conn.commit()
    logger.info("Database initialised at %s", settings.db_path)


def get_db_path() -> str:
    """Return resolved absolute path to the SQLite database."""
    return settings.db_path


async def get_db() -> AsyncIterator[aiosqlite.Connection]:
    """FastAPI dependency — yields a per-request aiosqlite connection."""
    db_path = settings.db_path
    if db_path != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)

    async with aiosqlite.connect(db_path) as conn:
        conn.row_factory = aiosqlite.Row
        await conn.execute("PRAGMA journal_mode = WAL")
        await conn.execute("PRAGMA foreign_keys = ON")
        yield conn
