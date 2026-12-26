"""
SQLite persistence layer for Bintang AI conversations and messages.
Supports multi-turn context tracking (`last_interaction_id`), multimodal attachments metadata,
search, rename, and conversation deletion.
"""

from __future__ import annotations

import contextlib
import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

from .config import DATA_DIR, DEFAULT_MODEL

DEFAULT_DB_PATH = DATA_DIR / "bintang_ai.db"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ConversationDB:
    """Thread-safe SQLite repository for Bintang AI chat history."""

    def __init__(self, db_path: Path = DEFAULT_DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    @contextlib.contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    visitor_id TEXT NOT NULL DEFAULT 'default',
                    title TEXT NOT NULL,
                    mode TEXT NOT NULL DEFAULT 'general',
                    model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
                    last_interaction_id TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                    content TEXT NOT NULL,
                    attachments_json TEXT NOT NULL DEFAULT '[]',
                    interaction_id TEXT,
                    model TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_messages_conversation
                    ON messages(conversation_id, created_at ASC);

                CREATE INDEX IF NOT EXISTS idx_conversations_updated
                    ON conversations(updated_at DESC);

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            # Migrate existing local SQLite databases seamlessly if visitor_id column doesn't exist yet
            cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(conversations)").fetchall()
            }
            if "visitor_id" not in cols:
                conn.execute(
                    "ALTER TABLE conversations ADD COLUMN visitor_id TEXT NOT NULL DEFAULT 'default'"
                )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_conversations_visitor ON conversations(visitor_id, updated_at DESC)"
            )

    def list_conversations(self, search: str = "", visitor_id: str = "default") -> List[Dict[str, Any]]:
        query_str = (search or "").strip()
        vis = (visitor_id or "default").strip()[:64]
        with self._lock, self._connect() as conn:
            if query_str:
                like = f"%{query_str}%"
                rows = conn.execute(
                    """
                    SELECT DISTINCT c.id, c.title, c.mode, c.model, c.last_interaction_id,
                           c.created_at, c.updated_at,
                           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
                           (SELECT m2.content FROM messages m2
                            WHERE m2.conversation_id = c.id
                            ORDER BY m2.created_at DESC LIMIT 1) AS preview
                    FROM conversations c
                    LEFT JOIN messages m ON m.conversation_id = c.id
                    WHERE c.visitor_id = ? AND (c.title LIKE ? OR m.content LIKE ?)
                    ORDER BY c.updated_at DESC
                    """,
                    (vis, like, like),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT c.id, c.title, c.mode, c.model, c.last_interaction_id,
                           c.created_at, c.updated_at,
                           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
                           (SELECT m2.content FROM messages m2
                            WHERE m2.conversation_id = c.id
                            ORDER BY m2.created_at DESC LIMIT 1) AS preview
                    FROM conversations c
                    WHERE c.visitor_id = ?
                    ORDER BY c.updated_at DESC
                    """,
                    (vis,),
                ).fetchall()

        results: List[Dict[str, Any]] = []
        for row in rows:
            preview_text = (row["preview"] or "").strip().replace("\n", " ")
            if len(preview_text) > 90:
                preview_text = preview_text[:90] + "…"
            results.append(
                {
                    "id": row["id"],
                    "title": row["title"],
                    "mode": row["mode"],
                    "model": row["model"],
                    "message_count": row["message_count"],
                    "preview": preview_text,
                    "created_at": row["created_at"],
                    "updated_at": row["updated_at"],
                }
            )
        return results

    def create_conversation(
        self,
        title: str = "Percakapan Baru",
        mode: str = "general",
        model: str = DEFAULT_MODEL,
        visitor_id: str = "default",
    ) -> Dict[str, Any]:
        conv_id = f"conv_{uuid.uuid4().hex[:16]}"
        vis = (visitor_id or "default").strip()[:64]
        now = _utc_now_iso()
        clean_title = (title or "Percakapan Baru").strip()[:120]
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO conversations (id, visitor_id, title, mode, model, last_interaction_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
                """,
                (conv_id, vis, clean_title, mode, model, now, now),
            )
        return {
            "id": conv_id,
            "visitor_id": vis,
            "title": clean_title,
            "mode": mode,
            "model": model,
            "last_interaction_id": None,
            "messages": [],
            "created_at": now,
            "updated_at": now,
        }

    def get_conversation(self, conv_id: str, visitor_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if visitor_id:
                conv = conn.execute(
                    "SELECT * FROM conversations WHERE id = ? AND visitor_id = ?",
                    (conv_id, visitor_id.strip()[:64]),
                ).fetchone()
            else:
                conv = conn.execute(
                    "SELECT * FROM conversations WHERE id = ?",
                    (conv_id,),
                ).fetchone()
            if not conv:
                return None
            msg_rows = conn.execute(
                "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC",
                (conv_id,),
            ).fetchall()

        messages: List[Dict[str, Any]] = []
        for m in msg_rows:
            try:
                attachments = json.loads(m["attachments_json"] or "[]")
            except json.JSONDecodeError:
                attachments = []
            messages.append(
                {
                    "id": m["id"],
                    "conversation_id": m["conversation_id"],
                    "role": m["role"],
                    "content": m["content"],
                    "attachments": attachments,
                    "interaction_id": m["interaction_id"],
                    "model": m["model"],
                    "created_at": m["created_at"],
                }
            )

        return {
            "id": conv["id"],
            "title": conv["title"],
            "mode": conv["mode"],
            "model": conv["model"],
            "last_interaction_id": conv["last_interaction_id"],
            "created_at": conv["created_at"],
            "updated_at": conv["updated_at"],
            "messages": messages,
        }

    def add_message(
        self,
        conv_id: str,
        role: str,
        content: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
        interaction_id: Optional[str] = None,
        model: Optional[str] = None,
    ) -> Dict[str, Any]:
        msg_id = f"msg_{uuid.uuid4().hex[:16]}"
        now = _utc_now_iso()

        # Store lightweight attachment metadata (including small preview thumbnails for images,
        # without duplicating huge document blobs in chat history payloads)
        stored_attachments: List[Dict[str, Any]] = []
        for att in attachments or []:
            att_type = att.get("kind", "file")
            if att_type == "citation":
                stored_attachments.append(
                    {
                        "kind": "citation",
                        "title": (att.get("title") or "Sumber Web")[:140],
                        "url": (att.get("url") or "")[:1000],
                    }
                )
                continue
            preview_data = att.get("preview_url")
            # Keep image data URL preview if reasonably sized (<= 2.5 MB) so user sees uploaded/generated image in history
            if not preview_data and att_type in ("image", "generated_image") and att.get("data"):
                raw_b64 = att["data"]
                if len(raw_b64) <= 3_400_000:
                    mime = att.get("mime_type", "image/png")
                    preview_data = f"data:{mime};base64,{raw_b64}"
            stored_attachments.append(
                {
                    "name": att.get("name", "lampiran"),
                    "mime_type": att.get("mime_type", "application/octet-stream"),
                    "size": att.get("size", 0),
                    "kind": att_type,
                    "preview_url": preview_data,
                }
            )

        attachments_json = json.dumps(stored_attachments, ensure_ascii=False)

        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO messages (id, conversation_id, role, content, attachments_json, interaction_id, model, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (msg_id, conv_id, role, content, attachments_json, interaction_id, model, now),
            )
            if interaction_id:
                conn.execute(
                    """
                    UPDATE conversations
                    SET last_interaction_id = ?, model = COALESCE(?, model), updated_at = ?
                    WHERE id = ?
                    """,
                    (interaction_id, model, now, conv_id),
                )
            else:
                conn.execute(
                    "UPDATE conversations SET updated_at = ? WHERE id = ?",
                    (now, conv_id),
                )

        return {
            "id": msg_id,
            "conversation_id": conv_id,
            "role": role,
            "content": content,
            "attachments": stored_attachments,
            "interaction_id": interaction_id,
            "model": model,
            "created_at": now,
        }

    def update_conversation(
        self,
        conv_id: str,
        title: Optional[str] = None,
        mode: Optional[str] = None,
        model: Optional[str] = None,
        last_interaction_id: Optional[str] = None,
        visitor_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        now = _utc_now_iso()
        with self._lock, self._connect() as conn:
            if visitor_id:
                existing = conn.execute(
                    "SELECT id FROM conversations WHERE id = ? AND visitor_id = ?",
                    (conv_id, visitor_id.strip()[:64]),
                ).fetchone()
            else:
                existing = conn.execute("SELECT id FROM conversations WHERE id = ?", (conv_id,)).fetchone()
            if not existing:
                return None
            if title is not None:
                conn.execute(
                    "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?",
                    (title.strip()[:120] or "Percakapan", now, conv_id),
                )
            if mode is not None:
                conn.execute(
                    "UPDATE conversations SET mode = ?, updated_at = ? WHERE id = ?",
                    (mode, now, conv_id),
                )
            if model is not None:
                conn.execute(
                    "UPDATE conversations SET model = ?, updated_at = ? WHERE id = ?",
                    (model, now, conv_id),
                )
            if last_interaction_id is not None:
                conn.execute(
                    "UPDATE conversations SET last_interaction_id = ?, updated_at = ? WHERE id = ?",
                    (last_interaction_id, now, conv_id),
                )
        return self.get_conversation(conv_id)

    def pop_last_assistant_message_for_regenerate(
        self, conv_id: str, visitor_id: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Remove the trailing assistant message so the last user prompt can be regenerated cleanly,
        and restore `last_interaction_id` to the preceding assistant message's interaction_id.
        """
        with self._lock, self._connect() as conn:
            if visitor_id:
                own = conn.execute(
                    "SELECT id FROM conversations WHERE id = ? AND visitor_id = ?",
                    (conv_id, visitor_id.strip()[:64]),
                ).fetchone()
                if not own:
                    return None
            rows = conn.execute(
                "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3",
                (conv_id,),
            ).fetchall()
            if not rows:
                return None
            latest = rows[0]
            if latest["role"] == "assistant":
                conn.execute("DELETE FROM messages WHERE id = ?", (latest["id"],))
                # Find previous assistant interaction_id if any
                prev_asst = conn.execute(
                    """
                    SELECT interaction_id FROM messages
                    WHERE conversation_id = ? AND role = 'assistant' AND interaction_id IS NOT NULL
                    ORDER BY created_at DESC, rowid DESC LIMIT 1
                    """,
                    (conv_id,),
                ).fetchone()
                prev_int_id = prev_asst["interaction_id"] if prev_asst else None
                conn.execute(
                    "UPDATE conversations SET last_interaction_id = ?, updated_at = ? WHERE id = ?",
                    (prev_int_id, _utc_now_iso(), conv_id),
                )
        return self.get_conversation(conv_id)

    def delete_conversation(self, conv_id: str, visitor_id: Optional[str] = None) -> bool:
        with self._lock, self._connect() as conn:
            if visitor_id:
                cur = conn.execute(
                    "DELETE FROM conversations WHERE id = ? AND visitor_id = ?",
                    (conv_id, visitor_id.strip()[:64]),
                )
            else:
                cur = conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
            return cur.rowcount > 0

    def clear_all_conversations(self, visitor_id: Optional[str] = None) -> int:
        with self._lock, self._connect() as conn:
            if visitor_id:
                cur = conn.execute(
                    "DELETE FROM conversations WHERE visitor_id = ?",
                    (visitor_id.strip()[:64],),
                )
            else:
                cur = conn.execute("DELETE FROM conversations")
            return cur.rowcount

    def get_setting(self, key: str, default: str = "") -> str:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
            return str(row["value"]) if row else default

    def set_setting(self, key: str, value: str) -> None:
        now = _utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, str(value), now),
            )

    def get_global_stats(self) -> Dict[str, int]:
        with self._lock, self._connect() as conn:
            c_count = conn.execute("SELECT COUNT(*) AS cnt FROM conversations").fetchone()["cnt"]
            m_count = conn.execute("SELECT COUNT(*) AS cnt FROM messages").fetchone()["cnt"]
            v_count = conn.execute("SELECT COUNT(DISTINCT visitor_id) AS cnt FROM conversations").fetchone()["cnt"]
        return {
            "total_conversations": int(c_count or 0),
            "total_messages": int(m_count or 0),
            "unique_visitors": int(v_count or 0),
        }
