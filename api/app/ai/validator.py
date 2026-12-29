"""
Hallucination guardrail for learning modules.

Detects two classes of problems:
  1. Invented software artifacts: pip install, git clone, URLs, etc.
  2. Invented structural artifacts: section numbers, appendix references,
     README references, filenames, demos, repos, "Getting Started" sections.

Any flagged term that is NOT present verbatim in the source title+excerpt
causes learning_module to be set to None and validator_result to "nulled".

Returns (sanitized_output, validator_result) where validator_result is one of:
  "passed"  — module kept; no bad patterns found
  "nulled"  — module set to None; invented artifact detected
  "skipped" — no learning_module present; nothing to check
"""
from __future__ import annotations

import logging
import re
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.schemas.item import ItemAIOutput

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Pattern groups
# ---------------------------------------------------------------------------

# Group 1: Software installation / cloning / URLs
# Capture group 1 is the entity name when present.
_INSTALL_PATTERNS: list[tuple[str, str]] = [
    ("pip_install",     r"\bpip\s+install\s+([a-zA-Z0-9_\-\.]+)"),
    ("git_clone",       r"\bgit\s+clone\s+([^\s]+)"),
    ("npm_install",     r"\bnpm\s+install\s+([a-zA-Z0-9_\-\./@]+)"),
    ("conda_install",   r"\bconda\s+install\s+([a-zA-Z0-9_\-\.]+)"),
    ("url",             r"\bhttps?://[^\s]+"),
    ("clone_repo",      r"\bclone\s+(?:the\s+)?([a-zA-Z0-9_\-\./]+)\s+repo"),
    ("install_package", r"\binstall\s+(?:the\s+)?([a-zA-Z0-9_\-\.]+)\s+package"),
]

# Group 2: Structural / document artifacts.
# These are matched as plain substrings (case-insensitive).
# If found in the lesson text but NOT in the source, the lesson is nulled.
_STRUCTURAL_PATTERNS: list[tuple[str, str]] = [
    ("section_number",   r"\bsection\s+\d+"),           # "Section 3", "Section 4.2"
    ("appendix",         r"\bappendix\b"),
    ("readme",           r"\breadme\b"),
    ("getting_started",  r"\bgetting\s+started\b"),
    ("provided_demo",    r"\bprovided\b"),               # "provided demo", "provided script"
    ("demo",             r"\bdemo\b"),
    ("repo",             r"\brepo\b"),
    # filenames with common code/data extensions (word boundary before name)
    ("filename",         r"\b\w[\w\-]*\.(py|ipynb|sh|yaml|yml|json|csv|txt|toml|cfg|ini)\b"),
]


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _in_source(term: str, source_text: str, source_text_clean: str) -> bool:
    """Return True if `term` (lowercased) appears in the source text."""
    term_l = term.lower()
    term_clean = re.sub(r"[-_,\.:;/\\]", " ", term_l).strip()
    return term_l in source_text or term_clean in source_text_clean


def _lesson_text(output: "ItemAIOutput") -> str:
    """Concatenate all lesson text fields into a single string for pattern checking."""
    lm = output.learning_module
    if lm is None:
        return ""
    parts: list[str] = []
    for field_val in lm.model_dump().values():
        if isinstance(field_val, str):
            parts.append(field_val)
        elif isinstance(field_val, list):
            parts.extend(str(v) for v in field_val if v)
    return " ".join(parts)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def _quote_in_source(quote: str, source_text: str, source_clean: str) -> bool:
    """Check if quote (5-25 words) appears verbatim in source text."""
    q_norm = " ".join(quote.lower().split())
    if q_norm in source_text:
        return True
    q_clean = re.sub(r"[-_,\.:;/\\]", " ", q_norm)
    q_clean = " ".join(q_clean.split())
    return q_clean in source_clean


def _code_or_command_in_source(code_or_cmd: str | None, source_text: str, source_clean: str) -> bool:
    """Validate that every command, flag, package name, and URL in code_or_command appears in source text."""
    if not code_or_cmd or not code_or_cmd.strip():
        return True

    cmd_norm = " ".join(code_or_cmd.lower().split())
    if cmd_norm in source_text or cmd_norm in source_clean:
        return True

    # Validate URLs
    for url in re.findall(r"https?://[^\s]+", code_or_cmd, re.IGNORECASE):
        if not _in_source(url.lower(), source_text, source_clean):
            return False

    # Validate flags (--flag / -f)
    for flag in re.findall(r"--?[a-zA-Z0-9_-]+", code_or_cmd):
        if not _in_source(flag.lower(), source_text, source_clean):
            return False

    # Validate packages
    for pkg in re.findall(r"\b(?:pip|npm|conda)\s+install\s+([a-zA-Z0-9_\-\./@]+)", code_or_cmd, re.IGNORECASE):
        if not _in_source(pkg.lower(), source_text, source_clean):
            return False

    for repo in re.findall(r"\bgit\s+clone\s+([^\s]+)", code_or_cmd, re.IGNORECASE):
        if not _in_source(repo.lower(), source_text, source_clean):
            return False

    # Check words > 2 chars
    words = [w for w in re.split(r"[\s;&|/>=<]+", cmd_norm) if len(w) > 2 and not w.isdigit()]
    for word in words:
        if not _in_source(word, source_text, source_clean):
            return False

    return True


def sanitize_item_output(
    output: "ItemAIOutput",
    source_title: str,
    source_excerpt: str | None,
    primary_text: str | None = None,
) -> tuple["ItemAIOutput", str]:
    """
    Validate output.learning_module against raw source text (title, excerpt, primary_text).

    Returns:
        (output, validator_result)
        validator_result is "passed", "nulled", or "skipped".
    """
    lm = output.learning_module
    if not lm:
        return output, "skipped"

    # Grounded step-based tutorials REQUIRE fetched primary_text; without it, tutorials are invalid
    if not primary_text and getattr(lm, "module_type", None) == "tutorial" and getattr(lm, "steps", None):
        logger.warning("tutorial_nulled_no_primary_text title=%r", source_title)
        output.learning_module = None
        return output, "nulled"

    combined_source = f"{source_title} {source_excerpt or ''} {primary_text or ''}".lower()
    source_text = " ".join(combined_source.split())
    source_clean = " ".join(re.sub(r"[-_,\.:;/\\]", " ", source_text).split())

    # --- Grounded Tutorial Step Validation ---
    if getattr(lm, "module_type", None) == "tutorial" and getattr(lm, "steps", None):
        valid_steps = []
        dropped_count = 0
        for step in lm.steps:
            quote = getattr(step, "evidence_quote", None) or ""
            words = quote.split()
            if len(words) < 5 or len(words) > 25:
                logger.warning("tutorial_step_dropped_invalid_word_count word_count=%d quote=%r", len(words), quote)
                dropped_count += 1
                continue

            if not _quote_in_source(quote, source_text, source_clean):
                logger.warning("tutorial_step_dropped_unquote_not_in_source quote=%r", quote)
                dropped_count += 1
                continue

            code_cmd = getattr(step, "code_or_command", None)
            if code_cmd and not _code_or_command_in_source(code_cmd, source_text, source_clean):
                logger.warning("tutorial_step_dropped_code_not_in_source code=%r", code_cmd)
                dropped_count += 1
                continue

            valid_steps.append(step)

        lm.steps = valid_steps
        if len(valid_steps) < 3:
            logger.warning(
                "tutorial_nulled_insufficient_grounded_steps valid=%d dropped=%d (falling back)",
                len(valid_steps),
                dropped_count,
            )
            output.learning_module = None
            return output, "nulled"

    lesson = _lesson_text(output)
    if not lesson.strip():
        return output, "skipped"

    # --- Check group 1: install / URL patterns ---
    for label, pattern in _INSTALL_PATTERNS:
        for match in re.finditer(pattern, lesson, re.IGNORECASE):
            matched_str = match.group(0).lower()
            entity = match.group(1).lower() if match.groups() else matched_str
            if not _in_source(entity, source_text, source_clean) and \
               not _in_source(matched_str, source_text, source_clean):
                logger.warning(
                    "lesson_nulled pattern=%s matched=%r entity=%r not in source",
                    label, matched_str, entity,
                )
                output.learning_module = None
                return output, "nulled"

    # --- Check group 2: structural / document artifact patterns ---
    for label, pattern in _STRUCTURAL_PATTERNS:
        for match in re.finditer(pattern, lesson, re.IGNORECASE):
            matched_str = match.group(0).lower()
            if not _in_source(matched_str, source_text, source_clean):
                logger.warning(
                    "lesson_nulled pattern=%s matched=%r not in source",
                    label, matched_str,
                )
                output.learning_module = None
                return output, "nulled"

    return output, "passed"
