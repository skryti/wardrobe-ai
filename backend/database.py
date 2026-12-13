"""SQLite persistence for the wardrobe (stdlib sqlite3, one connection per call, WAL mode)."""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator, Optional

import config
from models import (
    WardrobeItem,
    WardrobeItemCreate,
    WardrobeItemUpdate,
    WardrobeStats,
)

_COLUMNS = (
    "id", "name", "category", "type", "color", "color_hex", "season", "occasion",
    "formality", "warmth", "fit", "gender", "status", "wear_count", "image_url", "last_worn", "created_at",
)

_SCHEMA = """
CREATE TABLE IF NOT EXISTS wardrobe_items (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    category   TEXT NOT NULL,
    type       TEXT NOT NULL DEFAULT 'Top',
    color      TEXT NOT NULL DEFAULT 'Neutral',
    color_hex  TEXT NOT NULL DEFAULT '#9CA3AF',
    season     TEXT NOT NULL DEFAULT 'All-Season',
    occasion   TEXT NOT NULL DEFAULT 'College / Everyday',
    formality  TEXT NOT NULL DEFAULT 'Casual',
    warmth     INTEGER NOT NULL DEFAULT 1,
    fit        TEXT NOT NULL DEFAULT 'regular',
    gender     TEXT NOT NULL DEFAULT 'unisex',
    status     TEXT NOT NULL DEFAULT 'Clean',
    wear_count INTEGER NOT NULL DEFAULT 0,
    image_url  TEXT NOT NULL DEFAULT '',
    last_worn  TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_category ON wardrobe_items(category);
CREATE INDEX IF NOT EXISTS idx_items_status ON wardrobe_items(status);
CREATE INDEX IF NOT EXISTS idx_items_gender ON wardrobe_items(gender);
"""


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    """Open a short-lived connection; commit on success, roll back on error, always close."""
    conn = sqlite3.connect(config.DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA busy_timeout=10000")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _to_item(row: sqlite3.Row) -> WardrobeItem:
    return WardrobeItem(**{k: row[k] for k in _COLUMNS})


def _insert(conn: sqlite3.Connection, values: dict) -> None:
    conn.execute(
        f"INSERT INTO wardrobe_items ({', '.join(_COLUMNS)}) VALUES ({', '.join('?' * len(_COLUMNS))})",
        [values.get(c) for c in _COLUMNS],
    )


def _new_id() -> str:
    return "itm-" + uuid.uuid4().hex[:8]


def _ensure_columns(conn: sqlite3.Connection) -> None:
    """Backfill schema columns added after the initial release on existing dev databases."""
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(wardrobe_items)").fetchall()}
    if "fit" not in cols:
        conn.execute("ALTER TABLE wardrobe_items ADD COLUMN fit TEXT NOT NULL DEFAULT 'regular'")
    if "gender" not in cols:
        conn.execute("ALTER TABLE wardrobe_items ADD COLUMN gender TEXT NOT NULL DEFAULT 'unisex'")


# --------------------------------------------------------------------------- setup
def init_db() -> None:
    """Create the table and seed demo data when the closet is empty or needs starter migration."""
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with _connect() as conn:
        _ensure_table_exists = "SELECT name FROM sqlite_master WHERE type='table' AND name='wardrobe_items'"
        had_table = conn.execute(_ensure_table_exists).fetchone() is not None
        if had_table:
            _ensure_columns(conn)
        conn.executescript(_SCHEMA)
        (count,) = conn.execute("SELECT COUNT(*) FROM wardrobe_items").fetchone()
        if not config.SEED_PATH.exists():
            return
        seed = json.loads(config.SEED_PATH.read_text(encoding="utf-8"))
        if count == 0:
            for raw in seed:
                item = WardrobeItem(**raw)
                _insert(conn, item.model_dump())
            return
        # Sync starter seed rows (itm-w01..12, itm-m01..08) and remove legacy demo IDs while preserving user items.
        seed_ids = {raw["id"] for raw in seed}
        legacy_ids = [f"itm-{i:03d}" for i in range(1, 21)]
        extra_seed_ids = [
            f"itm-w{i:02d}" for i in range(13, 30) if f"itm-w{i:02d}" not in seed_ids
        ] + [
            f"itm-m{i:02d}" for i in range(9, 30) if f"itm-m{i:02d}" not in seed_ids
        ]
        to_prune = legacy_ids + extra_seed_ids
        if to_prune:
            marks = ", ".join("?" * len(to_prune))
            conn.execute(f"DELETE FROM wardrobe_items WHERE id IN ({marks})", to_prune)

        existing_rows = {
            r["id"]: r for r in conn.execute("SELECT id, name, image_url FROM wardrobe_items").fetchall()
        }
        for raw in seed:
            rid = raw["id"]
            if rid not in existing_rows:
                item = WardrobeItem(**raw)
                _insert(conn, item.model_dump())
                continue
            cur_row = existing_rows[rid]
            url = raw.get("image_url") or ""
            if (
                not cur_row["image_url"]
                or str(cur_row["image_url"]).startswith("http")
                or cur_row["image_url"] != url
                or cur_row["name"] != raw["name"]
            ):
                conn.execute(
                    "UPDATE wardrobe_items SET name=?, category=?, type=?, color=?, color_hex=?, season=?, "
                    "occasion=?, formality=?, warmth=?, fit=?, gender=?, image_url=? WHERE id=?",
                    (
                        raw["name"],
                        raw["category"],
                        raw["type"],
                        raw["color"],
                        raw["color_hex"],
                        raw["season"],
                        raw["occasion"],
                        raw["formality"],
                        raw["warmth"],
                        raw.get("fit", "regular"),
                        raw.get("gender", "unisex"),
                        url,
                        rid,
                    ),
                )


def count_items() -> int:
    with _connect() as conn:
        return conn.execute("SELECT COUNT(*) FROM wardrobe_items").fetchone()[0]


# --------------------------------------------------------------------------- reads
def list_items(
    category: Optional[str] = None,
    status: Optional[str] = None,
    q: Optional[str] = None,
    gender: Optional[str] = None,
) -> list[WardrobeItem]:
    """List items newest-first. `q` matches name/color/occasion/type/season/fit case-insensitively."""
    clauses: list[str] = []
    params: list[str] = []
    if category:
        clauses.append("LOWER(category) = LOWER(?)")
        params.append(category.strip())
    if status:
        clauses.append("LOWER(status) = LOWER(?)")
        params.append(status.strip())
    if gender and gender.strip().lower() in ("women", "men"):
        clauses.append("LOWER(gender) IN (LOWER(?), 'unisex')")
        params.append(gender.strip())
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        fields = ("name", "color", "occasion", "type", "season", "fit")
        clauses.append("(" + " OR ".join(f"LOWER({f}) LIKE ?" for f in fields) + ")")
        params.extend([like] * len(fields))
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM wardrobe_items {where} ORDER BY created_at DESC, id DESC", params
        ).fetchall()
    return [_to_item(r) for r in rows]


def get_item(item_id: str) -> Optional[WardrobeItem]:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM wardrobe_items WHERE id = ?", (item_id,)).fetchone()
    return _to_item(row) if row else None


def get_items_by_ids(ids: list[str]) -> list[WardrobeItem]:
    """Fetch items preserving the requested order; unknown ids are skipped."""
    if not ids:
        return []
    with _connect() as conn:
        marks = ", ".join("?" * len(ids))
        rows = conn.execute(f"SELECT * FROM wardrobe_items WHERE id IN ({marks})", ids).fetchall()
    by_id = {r["id"]: _to_item(r) for r in rows}
    return [by_id[i] for i in ids if i in by_id]


# --------------------------------------------------------------------------- writes
def _create(conn: sqlite3.Connection, data: WardrobeItemCreate) -> str:
    item_id = _new_id()
    values = data.model_dump()
    values.update(id=item_id, created_at=_now(), last_worn=None)
    _insert(conn, values)
    return item_id


def create_item(data: WardrobeItemCreate) -> WardrobeItem:
    return create_items([data])[0]


def create_items(items: list[WardrobeItemCreate]) -> list[WardrobeItem]:
    with _connect() as conn:
        ids = [_create(conn, d) for d in items]
    return get_items_by_ids(ids)


def update_item(item_id: str, patch: WardrobeItemUpdate) -> Optional[WardrobeItem]:
    changes = {k: v for k, v in patch.model_dump(exclude_unset=True).items() if k in _COLUMNS}
    # Required columns cannot be nulled by an explicit `null` in the PATCH body.
    changes = {k: v for k, v in changes.items() if v is not None or k == "last_worn"}
    if changes:
        assignments = ", ".join(f"{k} = ?" for k in changes)
        with _connect() as conn:
            cur = conn.execute(
                f"UPDATE wardrobe_items SET {assignments} WHERE id = ?", [*changes.values(), item_id]
            )
            if cur.rowcount == 0:
                return None
    return get_item(item_id)


def delete_item(item_id: str) -> bool:
    with _connect() as conn:
        return conn.execute("DELETE FROM wardrobe_items WHERE id = ?", (item_id,)).rowcount > 0


def log_wear(ids: list[str]) -> list[WardrobeItem]:
    """Increment wear_count and stamp last_worn (UTC, ISO with Z) for each existing id."""
    now = _now()
    with _connect() as conn:
        for item_id in dict.fromkeys(ids):
            conn.execute(
                "UPDATE wardrobe_items SET wear_count = wear_count + 1, last_worn = ? WHERE id = ?",
                (now, item_id),
            )
    return get_items_by_ids(ids)


# --------------------------------------------------------------------------- stats
def get_stats() -> WardrobeStats:
    with _connect() as conn:
        total = conn.execute("SELECT COUNT(*) FROM wardrobe_items").fetchone()[0]
        status_rows = conn.execute("SELECT status, COUNT(*) AS n FROM wardrobe_items GROUP BY status").fetchall()
        cat_rows = conn.execute("SELECT category, COUNT(*) AS n FROM wardrobe_items GROUP BY category").fetchall()
        top = conn.execute(
            "SELECT * FROM wardrobe_items WHERE wear_count > 0 ORDER BY wear_count DESC, created_at DESC, id LIMIT 1"
        ).fetchone()
    by_status = {r["status"]: r["n"] for r in status_rows}
    by_category = {c: 0 for c in ("Tops", "Bottoms", "Footwear", "Accessories")}
    by_category.update({r["category"]: r["n"] for r in cat_rows})
    return WardrobeStats(
        total=total,
        clean=by_status.get("Clean", 0),
        in_laundry=by_status.get("In Laundry", 0),
        most_worn=_to_item(top) if top else None,
        by_category=by_category,
    )
