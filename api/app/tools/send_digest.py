"""
Telegram digest CLI tool.

Usage:
  python -m app.tools.send_digest --test
  python -m app.tools.send_digest
"""
from __future__ import annotations

import argparse
import asyncio
import sys

import aiosqlite
import httpx

from app.config import settings
from app.database import init_db
from app.notifications.telegram import send_telegram_digest


def send_test_message() -> None:
    token = settings.telegram_bot_token
    chat_id = settings.telegram_chat_id

    if not token or not chat_id:
        print("Error: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing in environment/.env file.")
        sys.exit(1)

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": "AI Pulse test message",
        "parse_mode": "HTML",
    }

    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, json=payload)
    except Exception as exc:
        print(f"Error sending test message: {exc}")
        sys.exit(1)

    if resp.status_code == 200:
        print("Success: Test message sent to Telegram chat.")
    else:
        err_desc = "Unknown error"
        try:
            err_desc = resp.json().get("description", resp.text)
        except Exception:
            err_desc = resp.text
        print(f"Telegram API Error (HTTP {resp.status_code}): {err_desc}")
        sys.exit(1)


async def send_full_digest() -> None:
    token = settings.telegram_bot_token
    chat_id = settings.telegram_chat_id

    if not token or not chat_id:
        print("Error: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing in environment/.env file.")
        sys.exit(1)

    db_path = settings.db_path
    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)
        sent = await send_telegram_digest(db)
        if sent:
            print("Success: Telegram daily digest dispatched.")
        else:
            print("Digest not sent (silent skip, lock active, or no items in DB).")


async def preview_digest() -> None:
    from app.notifications.telegram import build_telegram_digest_content
    db_path = settings.db_path
    async with aiosqlite.connect(db_path) as db:
        db.row_factory = aiosqlite.Row
        await init_db(db)
        text, items = await build_telegram_digest_content(db)
        if not text:
            print("No digest content produced (0 items within 7-day window).")
            return
        print(f"=== DIGEST PREVIEW ({len(items)} items) ===")
        print(text)
        print("=== END PREVIEW ===")


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    parser = argparse.ArgumentParser(description="Dispatch Telegram daily digest or test message")
    parser.add_argument("--test", action="store_true", help="Send a short test message to verify Telegram setup")
    parser.add_argument("--preview", action="store_true", help="Print digest message to stdout without sending")
    args = parser.parse_args()

    if args.test:
        send_test_message()
    elif args.preview:
        asyncio.run(preview_digest())
    else:
        asyncio.run(send_full_digest())


if __name__ == "__main__":
    main()
