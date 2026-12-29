"""Pydantic v2 schemas for API request/response."""
from __future__ import annotations

import json
from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator


# ---------------------------------------------------------------------------
# LLM output schema  (validated per-item from LLM JSON)
# ---------------------------------------------------------------------------

class GroundedTutorialStep(BaseModel):
    instruction: str = Field(..., description="Actionable instruction step.")
    code_or_command: str | None = Field(default=None, description="Code snippet or CLI command if applicable.")
    explanation: str | None = Field(default=None, description="Brief explanation of how this step works.")
    evidence_quote: str = Field(..., description="Verbatim 5-25 word quote from source text proving this step.")


class GroundedTutorialLearningModule(BaseModel):
    """Grounded learning module for tool release notes / docs (category='tool')."""
    module_type: Literal["tutorial"] = "tutorial"
    steps: list[GroundedTutorialStep] = Field(default_factory=list, description="Grounded tutorial steps.")
    tutorial_5min: str | None = Field(default=None, description="Legacy 5-min tutorial field or excerpt guide.")
    practice_task: str | None = Field(default=None, description="Hands-on practice task.")
    challenge: str | None = Field(default=None, description="Harder variation task.")
    skill_gained: str | None = Field(default=None, description="Skill gained, 3-6 words.")
    next_topic: str | None = Field(default=None, description="Logical follow-up topic.")


class PaperLearningModule(BaseModel):
    """Reading note module for academic papers and items without primary source text."""
    module_type: Literal["paper", "reading_note"] = "reading_note"
    key_idea: str | None = Field(default=None, description="Core contribution in 1-2 sentences, attributed.")
    read_for: str | None = Field(default=None, description="What to look for while reading.")
    prerequisite_concepts: list[str] | None = Field(default=None, description="Prerequisite concepts.")
    skill_gained: str | None = Field(default=None, description="Skill gained, 3-6 words.")
    next_topic: str | None = Field(default=None, description="Logical follow-up topic.")


ReadingNoteLearningModule = PaperLearningModule


class LegacyTutorialLearningModule(BaseModel):
    """Legacy tutorial schema kept for backwards compat with older DB rows."""
    module_type: Literal["tutorial"] = "tutorial"
    tutorial_5min: str | None = Field(default=None)
    practice_task: str | None = Field(default=None)
    challenge: str | None = Field(default=None)
    skill_gained: str | None = Field(default=None)
    next_topic: str | None = Field(default=None)


TutorialLearningModule = GroundedTutorialLearningModule
LearningModule = GroundedTutorialLearningModule

AnyLearningModule = Annotated[
    PaperLearningModule | GroundedTutorialLearningModule | LegacyTutorialLearningModule,
    Field(discriminator="module_type"),
]


class ItemAIOutput(BaseModel):
    what_is_new: str = Field(..., min_length=1)
    why_it_matters: str = Field(..., min_length=1)
    who_should_care: list[str] = Field(..., min_length=1)
    how_to_use: str = Field(..., min_length=1)
    pro_tip: str = Field(..., min_length=1)
    category: Literal["news", "model", "tool", "api", "paper", "company"]
    importance_score: int = Field(..., ge=0, le=100)
    importance_reason: str = Field(..., min_length=1)
    learning_module: PaperLearningModule | GroundedTutorialLearningModule | LegacyTutorialLearningModule | None = None

    @model_validator(mode="before")
    @classmethod
    def coerce_and_normalize(cls, values):
        # Coerce who_should_care from comma-string to list
        wsc = values.get("who_should_care")
        if isinstance(wsc, str):
            values["who_should_care"] = [s.strip() for s in wsc.split(",") if s.strip()]

        # Inject module_type into learning_module if missing
        lm = values.get("learning_module")
        if isinstance(lm, dict) and "module_type" not in lm:
            if "steps" in lm:
                lm["module_type"] = "tutorial"
            else:
                lm["module_type"] = "reading_note"
            values["learning_module"] = lm
        return values


# ---------------------------------------------------------------------------
# Feed / list schema
# ---------------------------------------------------------------------------

class FeedItem(BaseModel):
    id: int
    title: str
    url: str
    author: str | None
    published_at: str | None
    category: str
    importance_score: int
    importance_reason: str | None
    what_is_new: str | None
    why_it_matters: str | None
    who_should_care: list[str]
    saved: bool
    processed_at: str
    source_name: str | None
    feed_score: float = 0.0
    matched_keywords: list[str] = Field(default_factory=list)
    match_type: Literal["keyword", "semantic", "hybrid"] | None = None
    is_completed: bool = False
    skill_area: str | None = None
    archived: bool = False

    @classmethod
    def from_row(cls, row) -> "FeedItem":
        return cls(
            id=row["id"],
            title=row["title"],
            url=row["url"],
            author=row["author"],
            published_at=row["published_at"],
            category=row["category"],
            importance_score=row["importance_score"],
            importance_reason=row["importance_reason"],
            what_is_new=row["what_is_new"],
            why_it_matters=row["why_it_matters"],
            who_should_care=_parse_json_list(row["who_should_care_json"]),
            saved=bool(row["saved"]),
            processed_at=row["processed_at"],
            source_name=row["source_name"] if "source_name" in row.keys() else None,
            feed_score=float(row["feed_score"]) if "feed_score" in row.keys() and row["feed_score"] is not None else 0.0,
            matched_keywords=_parse_json_list(row["matched_keywords_json"]) if "matched_keywords_json" in row.keys() else [],
            is_completed=bool(row["is_completed"]) if "is_completed" in row.keys() and row["is_completed"] else False,
            skill_area=row["skill_area"] if "skill_area" in row.keys() else None,
            archived=bool(row["archived"]) if "archived" in row.keys() and row["archived"] is not None else False,
        )


# ---------------------------------------------------------------------------
# Item detail schema
# ---------------------------------------------------------------------------

class ItemDetail(FeedItem):
    how_to_use: str | None
    pro_tip: str | None
    learning_module: dict | None

    @classmethod
    def from_row(cls, row) -> "ItemDetail":
        base = FeedItem.from_row(row)
        return cls(
            **base.model_dump(),
            how_to_use=row["how_to_use"],
            pro_tip=row["pro_tip"],
            learning_module=_parse_json_dict(row["learning_module_json"]),
        )


# ---------------------------------------------------------------------------
# Save / unsave
# ---------------------------------------------------------------------------

class SaveResponse(BaseModel):
    item_id: int
    saved: bool


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _parse_json_list(value: str | None) -> list:
    if not value:
        return []
    try:
        result = json.loads(value)
        return result if isinstance(result, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def _parse_json_dict(value: str | None) -> dict:
    if not value:
        return {}
    try:
        result = json.loads(value)
        return result if isinstance(result, dict) else {}
    except (json.JSONDecodeError, TypeError):
        return {}
