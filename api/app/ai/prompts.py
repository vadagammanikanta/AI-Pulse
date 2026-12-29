"""Prompt templates for LLM summarization and grounded tutorials."""
from __future__ import annotations

from typing import Sequence
from app.models.item import RawItem

PROMPT_VERSION = "v3.0"

# ---------------------------------------------------------------------------
# Batch prompt (N items → JSON array of N objects)
# ---------------------------------------------------------------------------

def _get_system_prompt(has_primary_text: bool) -> str:
    schema_section = """\
LEARNING MODULE SCHEMAS:

Schema A — Grounded Tutorial (FOR ITEMS WITH GROUNDED 'Primary Source Text'):
{
  "what_is_new": "<1-3 sentences, attributed>",
  "why_it_matters": "<1-3 sentences, attributed>",
  "who_should_care": ["developers","students","businesses"],
  "how_to_use": "<2-5 sentences: concrete first steps>",
  "pro_tip": "<1 sentence: non-obvious insight>",
  "category": "tool",
  "importance_score": <integer 0-100>,
  "importance_reason": "<1 sentence>",
  "learning_module": {
    "module_type": "tutorial",
    "steps": [
      {
        "instruction": "<Clear actionable step instruction>",
        "code_or_command": "<Code or CLI command from source, or null>",
        "explanation": "<Brief explanation>",
        "evidence_quote": "<VERBATIM 5-25 word quote directly from the Primary Source Text proving this step>"
      }
    ],
    "practice_task": "<Hands-on exercise prompt>",
    "challenge": "<Slightly harder variation>",
    "skill_gained": "<3-6 words>",
    "next_topic": "<Logical follow-up topic>"
  }
}
CRITICAL GROUNDING RULE FOR TUTORIAL STEPS:
Every step MUST contain an 'evidence_quote' that is a VERBATIM 5 to 25 word excerpt copied directly from the Primary Source Text.

Schema B — Reading Note (FOR ITEMS WITHOUT 'Primary Source Text' OR FOR PAPERS/NEWS):
{
  "what_is_new": "<1-3 sentences, attributed>",
  "why_it_matters": "<1-3 sentences, attributed>",
  "who_should_care": ["developers","students","businesses"],
  "how_to_use": "<2-5 sentences: concrete first steps>",
  "pro_tip": "<1 sentence: non-obvious insight>",
  "category": "<news|model|tool|api|paper|company>",
  "importance_score": <integer 0-100>,
  "importance_reason": "<1 sentence>",
  "learning_module": {
    "module_type": "reading_note",
    "key_idea": "<Core contribution or announcement in 1-2 sentences, attributed>",
    "read_for": "<What to focus on while reviewing this item>",
    "prerequisite_concepts": ["<concept 1>", "<concept 2>"],
    "skill_gained": "<3-6 words>",
    "next_topic": "<Logical follow-up topic>"
  }
}
""" if has_primary_text else """\
LEARNING MODULE SCHEMA — Reading Note ONLY:
NO 'Primary Source Text' is provided for this item. You MUST use Schema B (Reading Note).
NEVER output a tutorial module (module_type: "tutorial") or steps when Primary Source Text is absent.

Schema B — Reading Note:
{
  "what_is_new": "<1-3 sentences, attributed>",
  "why_it_matters": "<1-3 sentences, attributed>",
  "who_should_care": ["developers","students","businesses"],
  "how_to_use": "<2-5 sentences: concrete first steps>",
  "pro_tip": "<1 sentence: non-obvious insight>",
  "category": "<news|model|tool|api|paper|company>",
  "importance_score": <integer 0-100>,
  "importance_reason": "<1 sentence>",
  "learning_module": {
    "module_type": "reading_note",
    "key_idea": "<Core contribution or announcement in 1-2 sentences, attributed>",
    "read_for": "<What to focus on while reviewing this item>",
    "prerequisite_concepts": ["<concept 1>", "<concept 2>"],
    "skill_gained": "<3-6 words>",
    "next_topic": "<Logical follow-up topic>"
  }
}
"""

    return f"{_BATCH_SYSTEM_HEADER}\n\n{schema_section}\n\nScoring guide: 90-100 = major release/breakthrough, 70-89 = significant update, 50-69 = useful news, 30-49 = minor, <30 = low-signal.\n"


_BATCH_SYSTEM_HEADER = """\
You are an expert AI analyst. Your job is to analyse AI/ML news items and produce \
structured JSON. Return ONLY a valid JSON array — no markdown fences, no explanation, \
no preamble. Each element corresponds to the input item at the same index.

ABSOLUTE RULES — violating any of these causes the output to be discarded:
1. ATTRIBUTION: Always attribute novelty and capability claims to the authors or creators \
(use phrases like "The authors claim...", "According to the creators...", "The team reports..."). \
Never state unverified claims as fact.
2. SOURCE-ONLY: Never invent package names, CLI commands, pip install commands, URLs, API endpoints, \
filenames, repos, section numbers, README references, appendix references, demo names, \
or "Getting Started" sections. Only reference tools, libraries, commands, or code explicitly \
present in the source title, excerpt, or Primary Source Text.
3. THIN EXCERPT: If the excerpt/source text is too thin for a learning guide, set learning_module to null. \
Do not pad with invented content.\
"""
_ITEM_TEMPLATE = """\
--- ITEM {n} ---
Title: {title}
Source: {source}
Published: {published_at}
Excerpt: {excerpt}
URL: {url}
{primary_block}\
"""
def build_batch_prompt(
    items: Sequence[RawItem],
    primary_texts: dict[int, str] | None = None,
) -> str:
    primary_texts = primary_texts or {}
    has_primary = any(bool(primary_texts.get(item.id)) for item in items if item.id)
    system_prompt = _get_system_prompt(has_primary_text=has_primary)

    item_blocks = ""
    for i, item in enumerate(items):
        p_text = primary_texts.get(item.id) if item.id else None
        p_block = f"Primary Source Text:\n{p_text}\n" if p_text else ""
        item_blocks += _ITEM_TEMPLATE.format(
            n=i + 1,
            title=item.title,
            source=item.source_name or "unknown",
            published_at=item.published_at or "unknown",
            excerpt=item.excerpt or "(no excerpt)",
            url=item.url,
            primary_block=p_block,
        )

    return (
        f"{system_prompt}\n\nAnalyse the following {len(items)} item(s) "
        f"and return a JSON array of exactly {len(items)} object(s):\n\n{item_blocks}"
    )


def build_single_prompt(
    item: RawItem,
    primary_text: str | None = None,
) -> str:
    """Single-item prompt — response should be a JSON array of 1 element."""
    p_texts = {item.id: primary_text} if item.id and primary_text else {}
    return build_batch_prompt([item], primary_texts=p_texts)
