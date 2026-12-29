"""
Learning progress and coaching API router.

Endpoints:
- POST   /learning/{item_id}/complete
- DELETE /learning/{item_id}/complete
- PUT    /learning/{item_id}/notes
- GET    /learning/{item_id}/progress
- GET    /learning/summary
- GET    /learning/skills
- GET    /learning/queue
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.database import get_db
from app.dependencies import verify_api_key
from app.learning.queue import get_learning_queue
from app.learning.skills import get_skills_with_progress
from app.learning.streak import get_learning_progress_summary

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/learning", tags=["learning"], dependencies=[Depends(verify_api_key)])


class NotesUpdateRequest(BaseModel):
    notes: str = Field(default="", description="Personal notes or takeaways for this lesson")


class LearningProgressResponse(BaseModel):
    item_id: int
    status: str
    completed_at: str | None = None
    notes: str = ""


@router.post("/{item_id}/complete", response_model=LearningProgressResponse)
async def mark_item_complete(
    item_id: int,
    db: aiosqlite.Connection = Depends(get_db),
) -> LearningProgressResponse:
    # Check item exists
    async with db.execute("SELECT id FROM items WHERE id = ?", (item_id,)) as cur:
        item = await cur.fetchone()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    await db.execute(
        """
        INSERT INTO learning_progress (item_id, status, completed_at, notes)
        VALUES (?, 'done', ?, '')
        ON CONFLICT(item_id) DO UPDATE SET
            status = 'done',
            completed_at = COALESCE(learning_progress.completed_at, excluded.completed_at)
        """,
        (item_id, now_iso),
    )
    await db.commit()

    async with db.execute(
        "SELECT item_id, status, completed_at, notes FROM learning_progress WHERE item_id = ?",
        (item_id,),
    ) as cur:
        row = await cur.fetchone()

    logger.info("learning_item_completed item_id=%d at=%s", item_id, now_iso)
    return LearningProgressResponse(
        item_id=row["item_id"],
        status=row["status"],
        completed_at=row["completed_at"],
        notes=row["notes"] or "",
    )


@router.delete("/{item_id}/complete", response_model=LearningProgressResponse)
async def unmark_item_complete(
    item_id: int,
    db: aiosqlite.Connection = Depends(get_db),
) -> LearningProgressResponse:
    async with db.execute("SELECT id FROM items WHERE id = ?", (item_id,)) as cur:
        item = await cur.fetchone()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    await db.execute(
        """
        INSERT INTO learning_progress (item_id, status, completed_at, notes)
        VALUES (?, 'todo', NULL, '')
        ON CONFLICT(item_id) DO UPDATE SET
            status = 'todo',
            completed_at = NULL
        """,
        (item_id,),
    )
    await db.commit()

    async with db.execute(
        "SELECT item_id, status, completed_at, notes FROM learning_progress WHERE item_id = ?",
        (item_id,),
    ) as cur:
        row = await cur.fetchone()

    logger.info("learning_item_reset item_id=%d", item_id)
    return LearningProgressResponse(
        item_id=row["item_id"],
        status=row["status"],
        completed_at=None,
        notes=row["notes"] or "",
    )


@router.put("/{item_id}/notes", response_model=LearningProgressResponse)
async def update_item_notes(
    item_id: int,
    payload: NotesUpdateRequest,
    db: aiosqlite.Connection = Depends(get_db),
) -> LearningProgressResponse:
    async with db.execute("SELECT id FROM items WHERE id = ?", (item_id,)) as cur:
        item = await cur.fetchone()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    await db.execute(
        """
        INSERT INTO learning_progress (item_id, status, completed_at, notes)
        VALUES (?, 'todo', NULL, ?)
        ON CONFLICT(item_id) DO UPDATE SET
            notes = excluded.notes
        """,
        (item_id, payload.notes),
    )
    await db.commit()

    async with db.execute(
        "SELECT item_id, status, completed_at, notes FROM learning_progress WHERE item_id = ?",
        (item_id,),
    ) as cur:
        row = await cur.fetchone()

    return LearningProgressResponse(
        item_id=row["item_id"],
        status=row["status"],
        completed_at=row["completed_at"],
        notes=row["notes"] or "",
    )


@router.get("/{item_id}/progress", response_model=LearningProgressResponse)
async def get_item_progress(
    item_id: int,
    db: aiosqlite.Connection = Depends(get_db),
) -> LearningProgressResponse:
    async with db.execute(
        "SELECT item_id, status, completed_at, notes FROM learning_progress WHERE item_id = ?",
        (item_id,),
    ) as cur:
        row = await cur.fetchone()

    if not row:
        return LearningProgressResponse(item_id=item_id, status="todo", completed_at=None, notes="")

    return LearningProgressResponse(
        item_id=row["item_id"],
        status=row["status"],
        completed_at=row["completed_at"],
        notes=row["notes"] or "",
    )


@router.get("/summary")
async def get_summary(
    db: aiosqlite.Connection = Depends(get_db),
) -> dict[str, Any]:
    return await get_learning_progress_summary(db)


@router.get("/skills")
async def get_skills(
    db: aiosqlite.Connection = Depends(get_db),
) -> list[dict[str, Any]]:
    return await get_skills_with_progress(db)


@router.get("/queue")
async def get_queue(
    limit: int = Query(default=5, ge=1, le=20),
    db: aiosqlite.Connection = Depends(get_db),
) -> list[dict[str, Any]]:
    return await get_learning_queue(db, limit=limit)
