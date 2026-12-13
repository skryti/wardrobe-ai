"""Wardrobe AI MCP server.

Exposes the closet to any MCP client (Claude Desktop, MCP Inspector, ...).

    python wardrobe_mcp_server.py        # stdio transport
    mcp dev wardrobe_mcp_server.py      # MCP Inspector

The same FastMCP object is also mounted at /mcp (streamable HTTP) by main.py.
"""
from __future__ import annotations

import sys
from pathlib import Path

# Make top-level imports (database, models, services.*) work from any working directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from typing import Any, Optional  # noqa: E402

from mcp.server.fastmcp import FastMCP  # noqa: E402

import database as db  # noqa: E402
from models import Outfit, WardrobeItem  # noqa: E402
from services import similarity  # noqa: E402
from services.weather import get_weather  # noqa: E402

db.init_db()

mcp = FastMCP(
    "Wardrobe AI",
    instructions=(
        "Tools for a personal digital closet. Search clothes by category/occasion/color, check "
        "live weather, log what was worn, find look-alike or duplicate pieces before buying, "
        "and get a rules-based outfit suggestion built only from clean items."
    ),
)


def _brief(item: WardrobeItem) -> dict[str, Any]:
    """Compact JSON-friendly view of an item for tool results."""
    return {
        "id": item.id, "name": item.name, "category": item.category, "type": item.type,
        "color": item.color, "color_hex": item.color_hex, "occasion": item.occasion,
        "formality": item.formality, "season": item.season, "warmth": item.warmth,
        "status": item.status, "wear_count": item.wear_count, "last_worn": item.last_worn,
    }


@mcp.tool()
def search_wardrobe(
    category: Optional[str] = None,
    occasion: Optional[str] = None,
    color: Optional[str] = None,
    clean_only: bool = False,
) -> list[dict]:
    """Search the wardrobe.

    Args:
        category: Tops, Bottoms, Footwear or Accessories (case-insensitive). Omit for all.
        occasion: Text matched against the occasion, e.g. "Formal" or "Party".
        color: Text matched against the color name, e.g. "navy" or "black".
        clean_only: When true, exclude items currently in the laundry.
    """
    items = db.list_items(category=category, status="Clean" if clean_only else None)
    if occasion:
        items = [i for i in items if occasion.strip().lower() in i.occasion.lower()]
    if color:
        items = [i for i in items if color.strip().lower() in i.color.lower()]
    return [_brief(i) for i in items]


@mcp.tool()
async def get_city_weather(city: str) -> dict:
    """Get current weather for a city (OpenWeatherMap, Open-Meteo or an offline estimate).

    Returns temperature, feels-like, condition, humidity, wind and whether it is rainy.
    """
    return (await get_weather(city)).model_dump()


@mcp.tool()
def log_worn_outfit(item_ids: list[str]) -> dict:
    """Record that an outfit was worn today: increments wear_count and sets last_worn.

    Args:
        item_ids: Wardrobe item ids such as ["itm-001", "itm-004"]. Unknown ids are reported back.
    """
    updated = db.log_wear(item_ids)
    found = {i.id for i in updated}
    return {
        "updated": [_brief(i) for i in updated],
        "unknown_ids": [i for i in item_ids if i not in found],
    }


@mcp.tool()
def find_similar_items(description: str, color: Optional[str] = None) -> list[dict]:
    """Find closet items that look like a description (e.g. "black crew-neck tee").

    Args:
        description: Free-text description of the garment.
        color: Optional color name or hex value to bias the match.
    Returns items with a 0-1 `similarity` score, best first.
    """
    matches = similarity.find_similar(db.list_items(), description, color=color)
    return [{**_brief(item), "similarity": score} for item, score in matches]


@mcp.tool()
def check_duplicates(name: str, category: Optional[str] = None, color: Optional[str] = None) -> dict:
    """Check whether a piece you are considering buying duplicates something you own.

    Args:
        name: Name/description of the candidate piece.
        category: Optional category to restrict the comparison (Tops, Bottoms, ...).
        color: Optional color name or hex value.
    Returns {is_duplicate, message, matches}.
    """
    similar = similarity.find_similar(db.list_items(), name, color=color, category=category)
    is_dup, message, dupes = similarity.duplicate_message(similar)
    return {"is_duplicate": is_dup, "message": message, "matches": [_brief(i) for i in dupes]}


@mcp.tool()
async def suggest_outfit(
    occasion: str = "College / Everyday",
    mood: str = "Minimal & Clean",
    city: str = "Gwalior",
) -> dict:
    """Suggest an outfit from clean items, adapted to the city's current weather.

    Args:
        occasion: College / Everyday, Smart Casual, Party / Night Out, Formal / Presentation or Ethnic / Festive.
        mood: Minimal & Clean, Streetwear, Bold, Cozy or Sharp.
        city: City used for the weather lookup.
    Uses the deterministic rules engine (no AI key needed).
    """
    from models import RecommendRequest
    from services import stylist

    req = RecommendRequest(occasion=occasion, mood=mood, city=city)  # type: ignore[arg-type]
    weather = await get_weather(city)
    outfit: Outfit = stylist.recommend_outfit(db.list_items(), req, weather)
    return outfit.model_dump()


@mcp.resource("wardrobe://inventory-summary", mime_type="text/markdown")
def inventory_summary() -> str:
    """Markdown summary of the closet: counts by category and status, most worn, laundry list."""
    stats = db.get_stats()
    items = db.list_items()
    lines = [
        "# Wardrobe inventory",
        "",
        f"- Total items: {stats.total}",
        f"- Clean & ready: {stats.clean}",
        f"- In laundry: {stats.in_laundry}",
        "",
        "## By category",
        *[f"- {cat}: {n}" for cat, n in stats.by_category.items()],
        "",
        "## Most worn",
    ]
    worn = sorted((i for i in items if i.wear_count), key=lambda i: i.wear_count, reverse=True)[:5]
    lines += [f"- {i.name} ({i.wear_count}x)" for i in worn] or ["- Nothing logged yet"]
    lines += ["", "## In laundry"]
    laundry = [i for i in items if i.status == "In Laundry"]
    lines += [f"- {i.name} [{i.id}]" for i in laundry] or ["- Nothing in the laundry"]
    return "\n".join(lines)


if __name__ == "__main__":
    mcp.run()
