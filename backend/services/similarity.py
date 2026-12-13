"""Color math + lightweight text/color similarity used for duplicate detection.

Shared by services/stylist.py (rules engine), the REST API and wardrobe_mcp_server.py.
Pure Python, no I/O.
"""
from __future__ import annotations

import colorsys
import re
from typing import Iterable, Optional

from models import WardrobeItem

# Reference palette for naming sampled colors (name -> hex).
NAMED_COLORS: dict[str, str] = {
    "Black": "#111111",
    "Charcoal": "#2B2D31",
    "Grey": "#9CA3AF",
    "Light Grey": "#D1D5DB",
    "White": "#F7F7F5",
    "Ivory": "#F2EFE6",
    "Beige": "#D8C8A8",
    "Khaki": "#C2A878",
    "Tan": "#B07A45",
    "Camel": "#C19A6B",
    "Brown": "#6F4425",
    "Rust": "#B5532F",
    "Burgundy": "#6D1F2F",
    "Red": "#C62828",
    "Pink": "#E8A0B4",
    "Blush": "#E9C9C3",
    "Orange": "#E07B39",
    "Mustard": "#C9A227",
    "Yellow": "#F2D24B",
    "Gold": "#C9A24A",
    "Olive": "#556B2F",
    "Sage": "#9CAF88",
    "Green": "#2E7D4F",
    "Teal": "#1F7A7A",
    "Light Blue": "#8AA6C8",
    "Blue": "#3B5B85",
    "Indigo": "#2E3A59",
    "Navy": "#1F2A44",
    "Lavender": "#B8A9D9",
    "Purple": "#5B3A8C",
    "Silver": "#C0C4CC",
}

NEUTRALS = {"Black", "Charcoal", "Grey", "Light Grey", "White", "Ivory", "Beige", "Khaki", "Tan", "Camel", "Brown", "Navy", "Silver"}

_STOPWORDS = {"a", "an", "the", "and", "with", "of", "in", "for", "my", "new", "classic", "basic"}

# Words that mean the same garment, normalised to one token.
_SYNONYMS = {
    "tee": "tshirt",
    "tees": "tshirt",
    "t-shirt": "tshirt",
    "tshirts": "tshirt",
    "shirts": "shirt",
    "crewneck": "crew",
    "crew-neck": "crew",
    "pant": "trousers",
    "pants": "trousers",
    "trouser": "trousers",
    "jean": "jeans",
    "denims": "denim",
    "sneaker": "sneakers",
    "trainers": "sneakers",
    "shoe": "shoes",
    "boot": "boots",
    "sunglass": "sunglasses",
    "shades": "sunglasses",
    "hoody": "hoodie",
    "hoodies": "hoodie",
    "jumper": "sweater",
    "grey": "gray",
}


def hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return (156, 163, 175)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def rgb_to_hex(rgb: Iterable[float]) -> str:
    r, g, b = (max(0, min(255, int(round(c)))) for c in rgb)
    return f"#{r:02X}{g:02X}{b:02X}"


def color_distance(hex_a: str, hex_b: str) -> float:
    """Perceptually weighted RGB distance ('redmean'), roughly 0..765."""
    r1, g1, b1 = hex_to_rgb(hex_a)
    r2, g2, b2 = hex_to_rgb(hex_b)
    rmean = (r1 + r2) / 2
    dr, dg, db = r1 - r2, g1 - g2, b1 - b2
    return ((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db) ** 0.5


def color_similarity(hex_a: str, hex_b: str) -> float:
    """0..1 where 1 means identical."""
    return max(0.0, 1.0 - color_distance(hex_a, hex_b) / 400.0)


def nearest_color_name(hex_color: str) -> str:
    return min(NAMED_COLORS, key=lambda name: color_distance(hex_color, NAMED_COLORS[name]))


def is_neutral(hex_color: str) -> bool:
    return nearest_color_name(hex_color) in NEUTRALS


def hue_of(hex_color: str) -> tuple[float, float, float]:
    """Return (hue_degrees, saturation, lightness)."""
    r, g, b = (c / 255 for c in hex_to_rgb(hex_color))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    return h * 360, s, l


def tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9\-]+", text.lower())
    out: set[str] = set()
    for w in words:
        w = _SYNONYMS.get(w, w)
        if w and w not in _STOPWORDS:
            out.add(w)
    return out


def _resolve_color(color: Optional[str]) -> Optional[str]:
    """Accept a hex value or a color name; return a hex value or None."""
    if not color:
        return None
    c = color.strip()
    if re.fullmatch(r"#?[0-9A-Fa-f]{6}", c):
        return c if c.startswith("#") else f"#{c}"
    for name, hx in NAMED_COLORS.items():
        if name.lower() == c.lower():
            return hx
    for name, hx in NAMED_COLORS.items():
        if name.lower() in c.lower():
            return hx
    return None


def find_similar(
    items: list[WardrobeItem],
    description: str,
    color: Optional[str] = None,
    category: Optional[str] = None,
    limit: int = 5,
) -> list[tuple[WardrobeItem, float]]:
    """Rank wardrobe items by similarity to a free-text description (+ optional color/category).

    Score in 0..1 blends type/name token overlap (60%) and color closeness (40%).
    Items from a different category than `category` are excluded.
    """
    query = tokens(description)
    target_hex = _resolve_color(color)
    scored: list[tuple[WardrobeItem, float]] = []
    for item in items:
        if category and item.category != category:
            continue
        item_tokens = tokens(f"{item.name} {item.type} {item.color}")
        type_tokens = tokens(item.type)
        overlap = len(query & item_tokens) / max(1, len(query)) if query else 0.0
        type_hit = 1.0 if query & type_tokens else 0.0
        text_score = min(1.0, 0.6 * overlap + 0.6 * type_hit)
        if target_hex:
            color_score = color_similarity(target_hex, item.color_hex)
        else:
            color_score = 0.5 if not query else (1.0 if query & tokens(item.color) else 0.3)
        score = round(0.6 * text_score + 0.4 * color_score, 3)
        if score > 0.25:
            scored.append((item, score))
    scored.sort(key=lambda pair: pair[1], reverse=True)
    return scored[:limit]


def duplicate_message(similar: list[tuple[WardrobeItem, float]], threshold: float = 0.72) -> tuple[bool, str, list[WardrobeItem]]:
    """Summarise near-duplicates, e.g. 'You already own 2 black crew-neck tees'."""
    dupes = [item for item, score in similar if score >= threshold]
    if not dupes:
        return False, "Nothing like this in your closet yet — it would be a fresh addition.", []
    first = dupes[0]
    if len(dupes) == 1:
        return True, f"You already own a similar piece: your {first.name}.", dupes
    return True, f"You already own {len(dupes)} similar {first.color.lower()} {first.type.lower()}s.", dupes
