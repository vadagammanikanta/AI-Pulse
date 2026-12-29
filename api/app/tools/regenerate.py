"""
Force-regeneration CLI tool — re-summarizes existing items with the current prompt.

Usage:
  python -m app.tools.regenerate --limit 10
  python -m app.tools.regenerate --limit 10 --include-papers
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys

import aiosqlite

from app.ai.embedder import embed_text
from app.ai.llm_router import get_providers, _call_with_fallback, _extract_json_array
from app.ai.prompts import build_single_prompt, PROMPT_VERSION
from app.ai.validator import sanitize_item_output
from app.config import settings
from app.database import init_db
from app.models.item import RawItem
from app.schemas.item import ItemAIOutput

logging.basicConfig(
    level=settings.log_level,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)


async def run_regeneration(limit: int, include_papers: bool, category: str | None = None) -> None:
    db_path = settings.db_path
    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)

        # Build query for target items
        paper_filter = (
            "AND (ri.url LIKE '%arxiv%' or ri.source_id IN "
            "(SELECT id FROM sources WHERE type='arxiv' or name LIKE '%arxiv%'))"
            if include_papers else ""
        )
        category_filter = ""
        join_items = ""
        query_params: list[object] = []
        if category:
            join_items = "JOIN items i ON ri.id = i.raw_item_id"
            category_filter = "AND i.category = ?"
            query_params.append(category)

        query = f"""
            SELECT ri.*, s.name AS source_name, s.type AS source_type, s.source_weight
            FROM raw_items ri
            JOIN sources s ON ri.source_id = s.id
            {join_items}
            WHERE ri.status IN ('processed', 'pending', 'skipped') {paper_filter} {category_filter}
            ORDER BY ri.id DESC
            LIMIT ?
        """
        query_params.append(limit)
        async with db.execute(query, tuple(query_params)) as cur:
            rows = await cur.fetchall()

        if not rows:
            logger.warning("no_items_found_for_regeneration limit=%d papers=%s", limit, include_papers)
            return

        raw_items = [RawItem.from_row(r) for r in rows]
        providers = get_providers()
        logger.info("force_regenerating count=%d ver=%s providers=%s", len(raw_items), PROMPT_VERSION, [p.name for p in providers])

        from app.ingestion.primary_fetcher import fetch_primary_text

        counts = {"passed": 0, "nulled": 0, "skipped": 0, "failed": 0}
        schema_counts = {"tutorial": 0, "reading_note": 0, "none": 0}
        grounding_counts = {"passed": 0, "dropped_steps": 0, "fallbacks": 0, "nulled": 0}

        for item in raw_items:
            # Fetch primary text if tool / GitHub release
            primary_text = None
            if getattr(item, "source_type", None) == "github" or "release" in item.url.lower() or "github.com" in item.url.lower():
                primary_text = await fetch_primary_text(item.url)

            prompt = build_single_prompt(item, primary_text=primary_text)
            raw_resp = await _call_with_fallback(prompt, providers, db)
            if not raw_resp:
                logger.error("regen_failed item_id=%d title=%r", item.id, item.title)
                counts["failed"] += 1
                continue

            text, p_name, p_model, pt, ct = raw_resp
            arr = _extract_json_array(text)
            if not arr:
                logger.warning("regen_json_parse_failed item_id=%d — skipping (malformed JSON)", item.id)
                counts["failed"] += 1
                continue

            try:
                output = ItemAIOutput.model_validate(arr[0])
            except Exception as exc:
                logger.warning("regen_validation_failed item_id=%d err=%s", item.id, exc)
                counts["failed"] += 1
                continue

            # Run automated hallucination validator
            output, vr = sanitize_item_output(output, item.title, item.excerpt, primary_text=primary_text)

            # Fallback to reading note if tutorial validation failed
            if vr == "nulled" and primary_text:
                grounding_counts["fallbacks"] += 1
                logger.warning("tutorial_grounding_failed item_id=%d — falling back to reading_note", item.id)
                prompt_fb = build_single_prompt(item, primary_text=None)
                raw_fb = await _call_with_fallback(prompt_fb, providers, db)
                if raw_fb:
                    arr_fb = _extract_json_array(raw_fb[0])
                    if arr_fb:
                        try:
                            output_fb = ItemAIOutput.model_validate(arr_fb[0])
                            output, vr = sanitize_item_output(output_fb, item.title, item.excerpt, primary_text=None)
                        except Exception:
                            pass

            counts[vr] = counts.get(vr, 0) + 1
            if vr == "passed":
                grounding_counts["passed"] += 1
            elif vr == "nulled":
                grounding_counts["nulled"] += 1

            # Schema breakdown count
            if output.learning_module:
                m_type = getattr(output.learning_module, "module_type", "reading_note")
                if m_type == "tutorial":
                    schema_counts["tutorial"] += 1
                else:
                    schema_counts["reading_note"] += 1
            else:
                schema_counts["none"] += 1

            # Re-embed
            embed_text_input = f"{item.title}. {output.what_is_new}"
            embedding = await embed_text(embed_text_input)

            # Upsert into items table including validator_result
            lm_json = output.learning_module.model_dump_json() if output.learning_module else "{}"
            wsc_json = json.dumps(output.who_should_care)

            # Apply category and importance capping rules
            from app.pipeline.ranker import apply_category_and_score_rules
            category, importance_score = apply_category_and_score_rules(
                item.url, item.source_name, None, item.title, item.excerpt, output.category, output.importance_score
            )

            await db.execute(
                """
                INSERT INTO items (
                    raw_item_id, source_id, title, url, author, published_at,
                    category, importance_score, importance_reason,
                    what_is_new, why_it_matters, who_should_care_json,
                    how_to_use, pro_tip, learning_module_json,
                    embedding, embedding_model, validator_result
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(raw_item_id) DO UPDATE SET
                    category = excluded.category,
                    importance_score = excluded.importance_score,
                    importance_reason = excluded.importance_reason,
                    what_is_new = excluded.what_is_new,
                    why_it_matters = excluded.why_it_matters,
                    who_should_care_json = excluded.who_should_care_json,
                    how_to_use = excluded.how_to_use,
                    pro_tip = excluded.pro_tip,
                    learning_module_json = excluded.learning_module_json,
                    embedding = excluded.embedding,
                    embedding_model = excluded.embedding_model,
                    validator_result = excluded.validator_result,
                    processed_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
                """,
                (
                    item.id,
                    item.source_id,
                    item.title,
                    item.url,
                    item.author,
                    item.published_at,
                    category,
                    importance_score,
                    output.importance_reason,
                    output.what_is_new,
                    output.why_it_matters,
                    wsc_json,
                    output.how_to_use,
                    output.pro_tip,
                    lm_json,
                    embedding,
                    settings.embedding_model,
                    vr,
                ),
            )
            await db.commit()
            logger.info(
                "item_regenerated raw_item_id=%d category=%s validator=%s title=%r",
                item.id, output.category, vr, item.title,
            )

        print(
            f"\n=== Regeneration complete (PROMPT_VERSION={PROMPT_VERSION}) ===\n"
            f"  Total processed   : {len(raw_items)}\n"
            f"  Schema breakdown  :\n"
            f"    tutorial        : {schema_counts['tutorial']}\n"
            f"    reading_note    : {schema_counts['reading_note']}\n"
            f"    none            : {schema_counts['none']}\n"
            f"  Grounding results :\n"
            f"    passed          : {grounding_counts['passed']}\n"
            f"    fallbacks       : {grounding_counts['fallbacks']}\n"
            f"    nulled          : {grounding_counts['nulled']}\n"
            f"    failed          : {counts['failed']}\n"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Force-regenerate items with current LLM prompt")
    parser.add_argument("--limit", type=int, default=10, help="Number of items to regenerate")
    parser.add_argument("--include-papers", action="store_true", help="Filter for papers/arXiv items")
    parser.add_argument("--category", type=str, default=None, help="Filter items by category (e.g. tool, paper)")
    args = parser.parse_args()

    asyncio.run(run_regeneration(args.limit, args.include_papers, category=args.category))
    sys.exit(0)


if __name__ == "__main__":
    main()
