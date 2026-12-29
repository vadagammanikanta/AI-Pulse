"""Tests for Part B Grounded Tutorials & Primary Text Fetcher."""
from __future__ import annotations

import pytest
from unittest.mock import patch, AsyncMock, MagicMock

from app.ai.cache import _make_hash
from app.ai.validator import sanitize_item_output
from app.ingestion.primary_fetcher import clean_html_to_text, fetch_primary_text
from app.schemas.item import (
    GroundedTutorialLearningModule,
    GroundedTutorialStep,
    ItemAIOutput,
)


def test_clean_html_to_text():
    html = "<html><head><script>var x=1;</script></head><body><h1>Release v1.0</h1><p>Feature text &amp; description.</p></body></html>"
    text = clean_html_to_text(html)
    assert "Release v1.0 Feature text & description." in text
    assert "var x=1" not in text


@pytest.mark.asyncio
async def test_fetch_primary_text_success():
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.text = "<html><body>" + ("Important release feature " * 20) + "</body></html>"

    with patch("httpx.AsyncClient.get", new_callable=AsyncMock, return_value=mock_resp), \
         patch("app.ingestion.primary_fetcher.can_fetch_url", return_value=True):
        res = await fetch_primary_text("https://example.com/release")
        assert res is not None
        assert "Important release feature" in res


def test_validator_grounded_tutorial_pass():
    source_title = "vLLM v0.7 Release"
    source_excerpt = "High-performance LLM serving engine with paged attention support."
    primary_text = "vLLM v0.7 adds support for chunked prefill and speculative decoding engine out of the box."

    steps = [
        GroundedTutorialStep(
            instruction="Install vLLM release",
            explanation="Use pip to install vLLM",
            evidence_quote="High-performance LLM serving engine with paged attention support.",
        ),
        GroundedTutorialStep(
            instruction="Enable chunked prefill",
            explanation="Configure prefill flags",
            evidence_quote="vLLM v0.7 adds support for chunked prefill and speculative decoding engine out of the box.",
        ),
        GroundedTutorialStep(
            instruction="Run speculative decoding",
            explanation="Run inference engine",
            evidence_quote="adds support for chunked prefill and speculative decoding engine out of the box.",
        ),
    ]

    out = ItemAIOutput(
        what_is_new="New vLLM release",
        why_it_matters="Faster serving",
        who_should_care=["developers"],
        how_to_use="Run vllm serve",
        pro_tip="Use chunked prefill",
        category="tool",
        importance_score=85,
        importance_reason="Major release",
        learning_module=GroundedTutorialLearningModule(module_type="tutorial", steps=steps),
    )

    sanitized, result = sanitize_item_output(out, source_title, source_excerpt, primary_text=primary_text)
    assert result == "passed"
    assert sanitized.learning_module is not None
    assert len(sanitized.learning_module.steps) == 3


def test_validator_grounded_tutorial_drops_invalid_quote():
    source_title = "vLLM v0.7 Release"
    source_excerpt = "High-performance LLM serving engine with paged attention support."
    primary_text = "vLLM v0.7 adds support for chunked prefill and speculative decoding engine out of the box."

    steps = [
        GroundedTutorialStep(
            instruction="Step 1",
            evidence_quote="High-performance LLM serving engine with paged attention support.",
        ),
        GroundedTutorialStep(
            instruction="Step 2",
            evidence_quote="vLLM v0.7 adds support for chunked prefill and speculative decoding engine out of the box.",
        ),
        GroundedTutorialStep(
            instruction="Step 3",
            evidence_quote="Too short",  # < 5 words -> dropped
        ),
        GroundedTutorialStep(
            instruction="Step 4",
            evidence_quote="This quote does not appear anywhere in the source text at all.",  # Not in source -> dropped
        ),
    ]

    out = ItemAIOutput(
        what_is_new="New release",
        why_it_matters="Fast",
        who_should_care=["devs"],
        how_to_use="Use it",
        pro_tip="Tip",
        category="tool",
        importance_score=75,
        importance_reason="Good update",
        learning_module=GroundedTutorialLearningModule(module_type="tutorial", steps=steps),
    )

    # 2 valid steps survive (< 3 minimum required) -> module is nulled
    sanitized, result = sanitize_item_output(out, source_title, source_excerpt, primary_text=primary_text)
    assert result == "nulled"
    assert sanitized.learning_module is None


def test_cache_hash_includes_primary_text():
    h1 = _make_hash("Title", "https://url.com", "v3.0", "groq", primary_text=None)
    h2 = _make_hash("Title", "https://url.com", "v3.0", "groq", primary_text="Release notes content v1")
    h3 = _make_hash("Title", "https://url.com", "v3.0", "groq", primary_text="Release notes content v2")

    assert h1 != h2
    assert h2 != h3
def test_validator_drops_step_with_invented_command():
    source_title = "vLLM v0.7 Release"
    source_excerpt = "High-performance LLM serving engine with paged attention support."
    primary_text = "vLLM v0.7 adds support for chunked prefill and speculative decoding engine out of the box."

    steps = [
        GroundedTutorialStep(
            instruction="Step 1",
            code_or_command="vllm serve --chunked-prefill",  # chunked-prefill is in primary_text
            evidence_quote="vLLM v0.7 adds support for chunked prefill and speculative decoding engine out of the box.",
        ),
        GroundedTutorialStep(
            instruction="Step 2 - Invented Flag",
            code_or_command="vllm serve --invented-fake-flag-12345",  # invented flag -> dropped
            evidence_quote="High-performance LLM serving engine with paged attention support.",
        ),
        GroundedTutorialStep(
            instruction="Step 3 - Invented Package",
            code_or_command="pip install fake-hallucinated-package-xyz",  # invented package -> dropped
            evidence_quote="adds support for chunked prefill and speculative decoding engine out of the box.",
        ),
    ]

    out = ItemAIOutput(
        what_is_new="New release",
        why_it_matters="Fast",
        who_should_care=["devs"],
        how_to_use="Use it",
        pro_tip="Tip",
        category="tool",
        importance_score=75,
        importance_reason="Good update",
        learning_module=GroundedTutorialLearningModule(module_type="tutorial", steps=steps),
    )

    sanitized, result = sanitize_item_output(out, source_title, source_excerpt, primary_text=primary_text)
    # Only 1 step survived (< 3 min) -> module nulled
    assert result == "nulled"
    assert sanitized.learning_module is None
