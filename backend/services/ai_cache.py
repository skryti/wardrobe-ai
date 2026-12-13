"""Tiny SQLite-backed cache for structured AI responses.

Uses its own `ai_cache` table inside config.DB_PATH (created lazily). Every function is
failure-tolerant: a broken cache must never break an AI call.
"""
from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any, Optional

import config

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_ready_for: Optional[str] = None


def _connect() -> sqlite3.Connection:
    global _ready_for
    path = str(config.DB_PATH)
    conn = sqlite3.connect(path, timeout=10)
    if _ready_for != path:
        with _lock:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS ai_cache ("
                "key TEXT PRIMARY KEY, value TEXT NOT NULL, created_at TEXT NOT NULL)"
            )
            conn.commit()
            _ready_for = path
    return conn


def make_key(*parts: Any) -> str:
    """Stable sha256 over the JSON encoding of `parts`."""
    payload = json.dumps(parts, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def cache_get(key: str, max_age_s: Optional[float] = None) -> Optional[dict]:
    """Return the cached dict for `key`, or None when missing/expired/unreadable."""
    try:
        conn = _connect()
        try:
            row = conn.execute("SELECT value, created_at FROM ai_cache WHERE key = ?", (key,)).fetchone()
        finally:
            conn.close()
        if not row:
            return None
        if max_age_s is not None:
            created = datetime.fromisoformat(row[1])
            if (datetime.now(timezone.utc) - created).total_seconds() > max_age_s:
                return None
        value = json.loads(row[0])
        return value if isinstance(value, dict) else None
    except Exception as exc:  # noqa: BLE001 - cache must never raise
        logger.warning("ai_cache read failed: %s", exc)
        return None


def cache_set(key: str, value: dict) -> None:
    """Store `value` (JSON-serialisable dict) under `key`, replacing any previous entry."""
    try:
        conn = _connect()
        try:
            conn.execute(
                "INSERT OR REPLACE INTO ai_cache(key, value, created_at) VALUES (?, ?, ?)",
                (key, json.dumps(value, ensure_ascii=False), datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()
        finally:
            conn.close()
    except Exception as exc:  # noqa: BLE001
        logger.warning("ai_cache write failed: %s", exc)
