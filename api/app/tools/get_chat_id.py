"""
Telegram get_chat_id CLI tool.

Fetches chat details from Telegram getUpdates endpoint to identify TELEGRAM_CHAT_ID.
Never logs or prints the bot token.

Usage:
  python -m app.tools.get_chat_id
  python -m app.tools.get_chat_id --write-env
  python -m app.tools.get_chat_id --write-env --chat-id 123456789
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import httpx

from app.config import settings


def _update_env_file(chat_id: str | int) -> None:
    env_path = Path(".env")
    if not env_path.exists():
        alt_path = Path("api/.env")
        if alt_path.exists():
            env_path = alt_path

    content_lines: list[str] = []
    if env_path.exists():
        content_lines = env_path.read_text(encoding="utf-8").splitlines()

    new_lines: list[str] = []
    updated = False
    target_key = "TELEGRAM_CHAT_ID"

    for line in content_lines:
        if line.strip().startswith(f"{target_key}="):
            new_lines.append(f"{target_key}={chat_id}")
            updated = True
        else:
            new_lines.append(line)

    if not updated:
        new_lines.append(f"{target_key}={chat_id}")

    env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
    print(f"Successfully configured TELEGRAM_CHAT_ID in {env_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch Telegram chat ID for bot notification setup")
    parser.add_argument("--write-env", action="store_true", help="Write selected TELEGRAM_CHAT_ID to .env file")
    parser.add_argument("--chat-id", type=str, default=None, help="Specific chat ID to write if multiple exist")
    args = parser.parse_args()

    token = settings.telegram_bot_token
    if not token:
        print("Error: TELEGRAM_BOT_TOKEN is missing in environment or .env file.")
        print("Please set TELEGRAM_BOT_TOKEN in api/.env and retry.")
        sys.exit(1)

    url = f"https://api.telegram.org/bot{token}/getUpdates"

    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.get(url)
    except Exception as exc:
        print(f"Error calling Telegram API getUpdates endpoint: {exc}")
        sys.exit(1)

    if resp.status_code != 200:
        err_msg = resp.json().get("description") if resp.headers.get("content-type") == "application/json" else resp.text
        print(f"Telegram API Error (HTTP {resp.status_code}): {err_msg}")
        sys.exit(1)

    data = resp.json()
    updates = data.get("result", [])

    chats: dict[str, dict[str, str]] = {}
    for upd in updates:
        chat = None
        for key in ("message", "edited_message", "channel_post", "my_chat_member"):
            if key in upd and "chat" in upd[key]:
                chat = upd[key]["chat"]
                break
        if chat and "id" in chat:
            c_id = str(chat["id"])
            c_type = chat.get("type", "unknown")
            name_parts = [chat.get("first_name"), chat.get("last_name")]
            full_name = " ".join([p for p in name_parts if p]).strip()
            username = chat.get("username")
            title = chat.get("title")

            display_name = title or full_name or (f"@{username}" if username else "Unknown")
            chats[c_id] = {
                "id": c_id,
                "type": c_type,
                "name": display_name,
                "username": username or "",
            }

    if not chats:
        print("No messages found. Open your bot in Telegram, press Start, send any message, then run this again.")
        sys.exit(0)

    chat_list = list(chats.values())
    print(f"Found {len(chat_list)} distinct Telegram chat(s):\n")
    for idx, c in enumerate(chat_list, 1):
        u_info = f" (@{c['username']})" if c['username'] else ""
        print(f"  [{idx}] Chat ID: {c['id']} | Type: {c['type']} | Name: {c['name']}{u_info}")

    if args.write_env:
        selected_id = None
        if args.chat_id:
            selected_id = args.chat_id
        elif len(chat_list) == 1:
            selected_id = chat_list[0]["id"]
        else:
            print("\nMultiple chats found. Please run again with --write-env --chat-id <ID> to select a specific chat ID.")
            sys.exit(1)

        _update_env_file(selected_id)


if __name__ == "__main__":
    main()
