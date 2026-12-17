"""Deterministic rules-based stylist: the offline brain of Wardrobe AI.

Everything here is pure Python (plus Pillow for `heuristic_detect`) and deterministic for a given
input, so the app stays fully useful without Gemini. Gemini results are validated and gap-filled
with these functions as well (see services/gemini_ai.py).
"""
from __future__ import annotations

import colorsys
import hashlib
import itertools
import re
import uuid
import zlib
from functools import lru_cache
from typing import Optional

from PIL import Image

from models import (
    OUTERWEAR_TYPES,
    ColorHarmony,
    Compatibility,
    DetectedItem,
    DuplicateAlert,
    Outfit,
    OutfitRating,
    PackingOutfit,
    PackingPlan,
    PaletteColor,
    RatingBreakdown,
    RecommendRequest,
    ScanResult,
    ShoppingAnalysis,
    ShoppingPair,
    TripRequest,
    Weather,
    WardrobeItem,
)
from services import similarity
from services.similarity import hue_of, is_neutral, nearest_color_name

# --------------------------------------------------------------------------- constants
FORMALITY_LEVEL = {"Casual": 1.0, "Athleisure": 0.6, "Smart Casual": 2.0, "Festive": 2.6, "Formal": 3.0}
OCCASION_TARGET = {
    "College / Everyday": 1.0,
    "Smart Casual": 2.0,
    "Party / Night Out": 2.0,
    "Formal / Presentation": 3.0,
    "Ethnic / Festive": 2.6,
}

_OUTER = {t.lower() for t in OUTERWEAR_TYPES}
_FESTIVE_WORDS = (
    "kurta", "kurti", "sherwani", "nehru", "bandhgala", "mojari", "jutti", "juttis", "kolhapuri", "dhoti",
    "churidar", "pyjama", "palazzo", "dupatta", "banarasi", "chanderi", "anarkali", "saree", "lehenga",
    "angarkha", "stole", "ethnic", "traditional",
)

_FORMAL_PREFS = {
    "shirt": 1.6, "blouse": 1.4, "blazer": 1.4, "coat": 1.4, "tie": 1.6, "trousers": 1.9, "boots": 0.9, "loafers": 1.9, "oxfords": 2.0,
    "derby": 2.0, "heels": 1.4, "watch": 1.4, "belt": 1.4, "necklace": 0.6, "earrings": 0.8, "tote bag": 0.8,
    "chinos": 0.3, "polo": -0.3, "sweater": 0.2, "knit top": 0.4, "skirt": 1.0,
    "bag": -0.2, "crossbody bag": -0.3, "sneakers": -1.3, "t-shirt": -2.4, "cami": -1.8, "hoodie": -4.0, "sweatshirt": -2.6,
    "jeans": -1.9, "joggers": -3.0, "cargo": -3.0, "cargo pants": -3.0, "shorts": -4.0, "jacket": -0.8,
    "overshirt": -1.0, "sunglasses": -1.2, "cap": -3.0, "sandals": -3.0,
}
_ETHNIC_PREFS = {
    "kurta": 3.8, "kurti": 3.8, "palazzo": 3.4, "dupatta": 3.2, "juttis": 3.4, "earrings": 1.6, "necklace": 1.0,
    "chinos": 0.4, "loafers": 0.8, "heels": 0.8, "watch": 0.6,
    "shirt": -2.6, "t-shirt": -3.4, "blouse": -1.8, "cami": -2.2, "hoodie": -4.0, "sweatshirt": -3.5,
    "jeans": -2.4, "cargo": -3.5, "cargo pants": -3.5, "joggers": -3.5, "sneakers": -2.6, "crossbody bag": -1.4,
}
TYPE_PREFS: dict[str, dict[str, float]] = {
    "Formal / Presentation": _FORMAL_PREFS,
    "Ethnic / Festive": _ETHNIC_PREFS,
    "College / Everyday": {
        "t-shirt": 1.3, "knit top": 1.1, "hoodie": 0.8, "sweatshirt": 0.8, "jeans": 1.6, "sneakers": 1.6,
        "bag": 1.4, "crossbody bag": 1.5, "tote bag": 0.9, "cargo pants": 1.1,
        "sunglasses": 0.4, "overshirt": 0.5, "chinos": 0.4, "trousers": -0.5, "blazer": -1.5, "skirt": 0.4,
        "boots": -0.2, "watch": 0.3, "jacket": 0.3, "loafers": -0.6, "cargo": 0.8, "joggers": 0.5,
        "shorts": 0.5, "cap": 0.4, "kurti": -1.2, "kurta": -1.8, "palazzo": -1.2, "juttis": -1.4, "dupatta": -2.0,
    },
    "Smart Casual": {
        "shirt": 1.3, "blouse": 1.5, "knit top": 1.1, "skirt": 1.4, "chinos": 1.6, "jeans": 0.7,
        "boots": 1.2, "loafers": 1.2, "heels": 1.0, "sneakers": 0.4, "tote bag": 0.9,
        "t-shirt": -0.2, "polo": 1.0, "blazer": 1.0, "jacket": 0.7, "overshirt": 0.8, "sweater": 0.8,
        "watch": 1.0, "belt": 1.1, "necklace": 0.9, "earrings": 0.7, "sunglasses": 0.7, "bag": 0.2, "hoodie": -1.6, "sweatshirt": -0.8,
        "joggers": -2.2, "shorts": -2.0, "trousers": 0.9, "cargo": -0.8, "cargo pants": -0.8,
        "kurta": -2.0, "kurti": -1.4, "palazzo": -1.4, "dupatta": -2.2, "juttis": -1.4,
    },
    "Party / Night Out": {
        "jacket": 1.5, "blazer": 1.2, "cami": 1.7, "blouse": 1.1, "shirt": 0.9, "t-shirt": 0.3, "jeans": 1.3, "trousers": 1.0,
        "skirt": 1.2, "chinos": 0.4, "boots": 1.4, "heels": 1.6, "sneakers": 0.2, "loafers": 0.6,
        "necklace": 1.4, "earrings": 1.2, "sunglasses": 0.9, "watch": 0.9, "belt": 0.7, "bag": -0.6,
        "hoodie": -1.2, "sweatshirt": -1.4, "joggers": -2.0, "shorts": -1.5, "overshirt": -0.2,
        "kurta": -1.8, "kurti": -1.5, "palazzo": -1.4, "dupatta": -2.0,
    },
}

_TITLE_ADJ = {
    "Minimal & Clean": ["Crisp", "Quiet", "Clean", "Pared-Back"],
    "Streetwear": ["Urban", "Off-Duty", "Street-Ready", "Downtown"],
    "Bold": ["Statement", "Vivid", "Standout", "Confident"],
    "Cozy": ["Cozy", "Soft", "Warm-Toned", "Easy"],
    "Sharp": ["Sharp", "Tailored", "Polished", "Precise"],
}
_TITLE_PLACE = {
    "College / Everyday": "Campus",
    "Smart Casual": "City",
    "Party / Night Out": "Night",
    "Formal / Presentation": "Boardroom",
    "Ethnic / Festive": "Festive",
}
_TITLE_STYLE = {
    "Minimal & Clean": "Minimal",
    "Streetwear": "Street Edit",
    "Bold": "Statement",
    "Cozy": "Layers",
    "Sharp": "Tailoring",
}

_MOOD_RATIONALE = {
    "Minimal & Clean": "kept to calm, low-contrast tones for a clean minimal feel",
    "Streetwear": "leaning on relaxed streetwear staples for an off-duty edge",
    "Bold": "letting one saturated piece carry the look for a bolder statement",
    "Cozy": "choosing softer, warmer pieces so the look feels cozy",
    "Sharp": "tilting towards the most structured pieces for a sharp finish",
}
_OCCASION_RATIONALE = {
    "College / Everyday": "an easy everyday look that works from lectures to the canteen",
    "Smart Casual": "a smart-casual mix that is dressier than jeans-and-tee without feeling stiff",
    "Party / Night Out": "a night-out look with a jacket and darker, bolder pieces",
    "Formal / Presentation": "a formal, presentation-ready look with the sharpest pieces you own",
    "Ethnic / Festive": "a festive-ready look",
}


# --------------------------------------------------------------------------- small helpers
def _clean(items: list[WardrobeItem], gender: Optional[str] = None) -> list[WardrobeItem]:
    pool = [i for i in items if i.status == "Clean"]
    if gender in ("women", "men"):
        gender_pool = [i for i in pool if i.gender in (gender, "unisex")]
        if gender_pool:
            return gender_pool
    return pool


def _is_outer(item: WardrobeItem) -> bool:
    return item.category == "Tops" and item.type.strip().lower() in _OUTER


def _ttype(item: WardrobeItem) -> str:
    return item.type.strip().lower()


def _is_festive(item: WardrobeItem) -> bool:
    text = f"{item.type} {item.name}".lower()
    return item.formality == "Festive" or any(w in text for w in _FESTIVE_WORDS)


def _level(item: WardrobeItem) -> float:
    return FORMALITY_LEVEL.get(item.formality, 1.0)


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _seed(*parts: object) -> int:
    return zlib.crc32("|".join(str(p) for p in parts).encode("utf-8"))


def _jitter(variant: int, item_id: str) -> float:
    """Deterministic pseudo-random value in [-0.5, 0.5] (0 for variant 0)."""
    if variant <= 0:
        return 0.0
    return (_seed(variant, item_id) % 1000) / 1000.0 - 0.5


def _live_weather(weather: Optional[Weather]) -> Optional[Weather]:
    if weather is None or not weather.is_live or weather.temp_c is None:
        return None
    return weather


def _temp(weather: Optional[Weather]) -> Optional[float]:
    live = _live_weather(weather)
    if live is None or live.temp_c is None:
        return None
    feels = live.feels_like_c if live.feels_like_c is not None else live.temp_c
    return (live.temp_c + feels) / 2.0


@lru_cache(maxsize=2048)
def _color_info(hex_color: str) -> tuple[float, float, float, bool]:
    h, s, l = hue_of(hex_color)
    neutral = is_neutral(hex_color) or s < 0.14 or l < 0.1 or l > 0.93
    return h, s, l, neutral


def _hue_diff(a: float, b: float) -> float:
    d = abs(a - b) % 360
    return min(d, 360 - d)


def _join_names(names: list[str]) -> str:
    if not names:
        return ""
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + " and " + names[-1]


# --------------------------------------------------------------------------- color harmony
def analyze_harmony(hexes: list[str]) -> tuple[str, float, str]:
    """Classify a palette and return (scheme, score 0-10, human note)."""
    unique = list(dict.fromkeys(h.upper() for h in hexes if h))
    if not unique:
        return "Neutral Monochrome", 6.0, "No colors to analyse yet."
    infos = [_color_info(h) for h in unique]
    lights = [i[2] for i in infos]
    spread = max(lights) - min(lights)
    chromatic = [i for i in infos if not i[3]]

    if not chromatic:
        if spread >= 0.5:
            return "Neutral Monochrome", 9.2, "All neutrals with a strong light-to-dark range, which reads clean and intentional."
        if spread >= 0.25:
            return "Neutral Monochrome", 8.8, "A calm all-neutral palette with enough tonal variation to avoid looking flat."
        return "Neutral Monochrome", 8.0, "A very tonal neutral palette; safe and clean, though a touch of contrast would lift it."

    # cluster chromatic hues (within 35 degrees = same family)
    clusters: list[list[float]] = []
    for h, _s, _l, _n in chromatic:
        for c in clusters:
            if _hue_diff(c[0], h) <= 35:
                c.append(h)
                break
        else:
            clusters.append([h])
    max_sat = max(i[1] for i in chromatic)

    if len(clusters) == 1:
        if len(chromatic) == 1:
            score = 8.4 if max_sat > 0.6 else 8.9
            return "Tonal Neutrals + Accent", score, "Neutral base with a single color accent, the easiest way to look put together."
        return "Analogous", 8.5 + (0.3 if len(chromatic) < len(infos) else 0.0), "Neighbouring shades of one color family grounded by neutrals."
    if len(clusters) == 2:
        diff = _hue_diff(clusters[0][0], clusters[1][0])
        if diff >= 140:
            has_neutral = len(chromatic) < len(infos)
            return "Complementary", 8.0 + (0.4 if has_neutral else 0.0), "Opposing hues create energy; the neutrals keep it wearable."
        return "Analogous", 8.2, "Two close hue families sit well together."
    penalty = 0.6 * (len(clusters) - 3)
    return "High Contrast", _clamp(6.8 - penalty, 4.5, 7.2), "Several distinct hues compete; consider calming one of them with a neutral."


def palette_of(items: list[WardrobeItem]) -> list[PaletteColor]:
    seen: set[str] = set()
    out: list[PaletteColor] = []
    for it in items:
        key = it.color_hex.upper()
        if key in seen:
            continue
        seen.add(key)
        out.append(PaletteColor(name=it.color, hex=it.color_hex))
    return out


def harmony_for(items: list[WardrobeItem]) -> ColorHarmony:
    scheme, score, notes = analyze_harmony([i.color_hex for i in items])
    return ColorHarmony(scheme=scheme, score=round(score, 1), palette=palette_of(items), notes=notes)


# --------------------------------------------------------------------------- weather
def _target_warmth(t: float) -> float:
    if t >= 30:
        return 1.0
    if t >= 26:
        return 1.5
    if t >= 20:
        return 2.0
    if t >= 16:
        return 3.0
    if t >= 10:
        return 4.0
    return 5.5


def _upper_warmth(selected: list[WardrobeItem]) -> int:
    return sum(i.warmth for i in selected if i.category == "Tops")


def _weather_fit(selected: list[WardrobeItem], weather: Optional[Weather]) -> float:
    if weather is None:
        return 8.0
    t = _temp(weather) or weather.temp_c
    warmth = _upper_warmth(selected)
    target = _target_warmth(t)
    diff = warmth - target
    fit = 10.0 - (2.2 * diff if diff > 0 else 1.9 * -diff)
    if t >= 26 and any(_is_outer(i) and i.warmth >= 3 for i in selected):
        fit -= 2.0
    if weather.is_rainy:
        foot = [i for i in selected if i.category == "Footwear"]
        bottoms = [i for i in selected if i.category == "Bottoms"]
        if any(_ttype(f) == "boots" for f in foot):
            fit += 0.6
        elif any("suede" in f.name.lower() or _color_info(f.color_hex)[2] > 0.75 for f in foot):
            fit -= 1.2
        if any(_color_info(b.color_hex)[2] < 0.35 for b in bottoms):
            fit += 0.4
        elif any(_color_info(b.color_hex)[2] > 0.72 for b in bottoms):
            fit -= 0.7
        if any(_ttype(i) == "sunglasses" for i in selected):
            fit -= 0.4
    return round(_clamp(fit, 3.0, 10.0), 1)


# --------------------------------------------------------------------------- item scoring
def _type_pref(item: WardrobeItem, occasion: str) -> float:
    prefs = TYPE_PREFS.get(occasion, {})
    bonus = prefs.get(_ttype(item), 0.0)
    if occasion == "Ethnic / Festive":
        if _is_festive(item):
            bonus += 6.5
        elif item.category != "Accessories":
            bonus -= 3.5
    elif _is_festive(item):
        bonus -= 4.0
    return bonus


def _mood_bonus(item: WardrobeItem, mood: str, temp: Optional[float]) -> float:
    h, s, l, neutral = _color_info(item.color_hex)
    t = _ttype(item)
    text = f"{item.name} {item.color}".lower()
    if mood == "Minimal & Clean":
        b = 0.9 if neutral else (-1.3 if s > 0.45 else -0.4)
        if any(w in text for w in ("plaid", "graphic", "print", "stripe", "check")):
            b -= 0.8
        return b
    if mood == "Streetwear":
        b = {"t-shirt": 1.2, "hoodie": 1.5, "sweatshirt": 1.3, "sneakers": 1.7, "cargo": 1.2,
             "joggers": 1.2, "jeans": 1.0, "cap": 1.0, "bag": 0.5, "jacket": 0.6, "overshirt": 0.4}.get(t, 0.0)
        if t in ("shirt", "trousers", "loafers", "blazer", "oxfords", "derby"):
            b -= 1.1
        return b
    if mood == "Bold":
        # Scale with saturation so genuinely vivid statement pieces (e.g. a rust bomber) beat
        # muted darks that only just clear a saturation threshold (e.g. indigo denim).
        b = 4.0 * max(0.0, s - 0.2) if not neutral else 0.0
        if not neutral and s > 0.4 and 0.3 <= l <= 0.7:
            b += 0.6  # vivid mid-tone: reads as a true accent colour
        if item.category == "Accessories" and "gold" in text:
            b += 0.8
        return b
    if mood == "Cozy":
        if temp is not None and temp > 24:
            return 0.0
        b = 0.55 * item.warmth
        if t in ("sweater", "hoodie", "sweatshirt", "overshirt"):
            b += 1.0
        if t == "boots":
            b += 0.6
        return b
    if mood == "Sharp":
        b = {"Formal": 1.6, "Smart Casual": 0.6}.get(item.formality, -0.8)
        if t in ("watch",):
            b += 1.0
        if t == "belt":
            b += 0.7
        if t in ("t-shirt", "hoodie", "sweatshirt", "joggers", "cargo"):
            b -= 1.0
        if l < 0.3:
            b += 0.4
        return b
    return 0.0


def _item_score(item: WardrobeItem, occasion: str, mood: str, weather: Optional[Weather], festive_available: bool) -> float:
    target = OCCASION_TARGET.get(occasion, 1.0)
    weight = 0.6 if item.category == "Accessories" else 1.4
    s = -weight * abs(_level(item) - target)
    s += _type_pref(item, occasion)
    if item.occasion == occasion:
        s += 0.9
    if occasion == "Ethnic / Festive" and not festive_available and item.formality == "Formal":
        s += 0.8
    if occasion == "Party / Night Out":
        l = _color_info(item.color_hex)[2]
        s += 0.7 if l < 0.35 else (-0.4 if l > 0.8 and item.category != "Footwear" else 0.0)
    t = _temp(weather)
    s += _mood_bonus(item, mood, t)
    if weather is not None and t is not None:
        if item.season == "Winter" and t >= 26:
            s -= 2.5
        if item.season == "Summer" and t <= 16:
            s -= 2.0
        if item.season == "Monsoon" and weather.is_rainy:
            s += 0.8
        if weather.is_rainy:
            l = _color_info(item.color_hex)[2]
            if item.category == "Footwear":
                if "suede" in item.name.lower():
                    s -= 2.4
                else:
                    s += 3.0 if _ttype(item) == "boots" else (-1.5 if l > 0.75 else 0.0)
            elif item.category == "Bottoms":
                s += 0.6 if l < 0.35 else (-1.0 if l > 0.72 else 0.0)
            if _ttype(item) == "sunglasses":
                s -= 1.6
        elif weather.icon == "clear" and t >= 22 and _ttype(item) == "sunglasses":
            s += 0.8
    return s


# --------------------------------------------------------------------------- outfit selection
def _outer_policy(weather: Optional[Weather], occasion: str, mood: str) -> tuple[bool, bool, float]:
    """Return (allow_none, hot, bias) for the outerwear slot."""
    t = _temp(weather)
    rainy = bool(weather and weather.is_rainy)
    if t is not None and t >= 26:
        return True, True, -3.0
    if t is not None and t <= 16:
        return False, False, 1.5
    bias = -1.3 if t is not None else -1.8
    if occasion == "Party / Night Out":
        bias += 1.7
    if mood == "Cozy":
        bias += 1.5
    if rainy:
        bias += 1.6
    if t is not None and t <= 20:
        bias += 1.5
    return True, False, bias


def _combo_extra(combo: list[WardrobeItem], mood: str) -> float:
    scheme, hscore, _ = analyze_harmony([i.color_hex for i in combo])
    extra = 0.45 * hscore
    upper = next((i for i in combo if _is_outer(i)), None) or next((i for i in combo if i.category == "Tops"), None)
    bottom = next((i for i in combo if i.category == "Bottoms"), None)
    if upper is not None and bottom is not None:
        dl = abs(_color_info(upper.color_hex)[2] - _color_info(bottom.color_hex)[2])
        if 0.18 <= dl <= 0.7:
            extra += 0.6
        elif dl < 0.1 and scheme != "Neutral Monochrome":
            extra -= 0.8
    if mood == "Minimal & Clean" and scheme in ("Neutral Monochrome", "Tonal Neutrals + Accent"):
        extra += 0.6
    if mood == "Bold" and scheme in ("Tonal Neutrals + Accent", "Complementary"):
        extra += 0.9
    return extra


def _pick_accessories(
    accessories: list[WardrobeItem],
    chosen: list[WardrobeItem],
    occasion: str,
    mood: str,
    weather: Optional[Weather],
    variant: int,
    festive_available: bool,
) -> list[WardrobeItem]:
    foot = next((i for i in chosen if i.category == "Footwear"), None)
    scored: list[tuple[float, WardrobeItem]] = []
    for acc in accessories:
        s = _item_score(acc, occasion, mood, weather, festive_available) + _jitter(variant, acc.id)
        if _ttype(acc) == "belt" and foot is not None:
            s += 0.8 * similarity.color_similarity(acc.color_hex, foot.color_hex)
        scored.append((s, acc))
    scored.sort(key=lambda p: (-p[0], p[1].id))
    picked: list[WardrobeItem] = []
    used_types: set[str] = set()
    thresholds = (-99.0, 0.6, 1.0)
    for s, acc in scored:
        if len(picked) >= 3:
            break
        if _ttype(acc) in used_types:
            continue
        if s >= thresholds[len(picked)]:
            picked.append(acc)
            used_types.add(_ttype(acc))
    return picked


def _select(
    clean: list[WardrobeItem], occasion: str, mood: str, weather: Optional[Weather], variant: int
) -> tuple[Optional[WardrobeItem], Optional[WardrobeItem], Optional[WardrobeItem], Optional[WardrobeItem], list[WardrobeItem]]:
    festive_available = any(_is_festive(i) for i in clean)

    def score(i: WardrobeItem) -> float:
        return _item_score(i, occasion, mood, weather, festive_available)

    def ranked(pool: list[WardrobeItem], k: int) -> list[WardrobeItem]:
        return sorted(pool, key=lambda i: (-score(i), i.id))[:k]

    all_tops = [i for i in clean if i.category == "Tops"]
    base_tops = [i for i in all_tops if not _is_outer(i)] or all_tops
    outers = [i for i in all_tops if _is_outer(i) and i not in base_tops]
    bottoms = [i for i in clean if i.category == "Bottoms"]
    shoes = [i for i in clean if i.category == "Footwear"]
    accessories = [i for i in clean if i.category == "Accessories"]

    if occasion == "Ethnic / Festive" and festive_available:
        festive_tops = [i for i in base_tops if _is_festive(i)]
        if festive_tops:
            base_tops = festive_tops
        festive_bottoms = [i for i in bottoms if _is_festive(i)]
        if festive_bottoms:
            bottoms = festive_bottoms
        festive_shoes = [i for i in shoes if _is_festive(i)]
        if festive_shoes:
            shoes = festive_shoes

    allow_none, hot, outer_bias = _outer_policy(weather, occasion, mood)
    outer_opts: list[Optional[WardrobeItem]] = list(ranked(outers, 3))
    if hot:
        outer_opts = [o for o in outer_opts if o.warmth < 3]
    if allow_none or not outer_opts:
        outer_opts.append(None)

    top_opts = ranked(base_tops, 6) or [None]
    bottom_opts = ranked(bottoms, 4) or [None]
    shoe_opts = ranked(shoes, 4) or [None]
    t = _temp(weather)

    scored_combos: list[tuple[float, list[Optional[WardrobeItem]]]] = []
    for top, outer, bottom, shoe in itertools.product(top_opts, outer_opts, bottom_opts, shoe_opts):
        parts = [p for p in (top, outer, bottom, shoe) if p is not None]
        total = sum(score(p) for p in parts if p is not outer)
        if outer is not None:
            total += 0.6 * score(outer) + outer_bias
        if parts:
            total += _combo_extra(parts, mood)
            if weather is not None:
                total += 0.25 * _weather_fit(parts, weather)
            elif t is None:
                total += 0.0
        scored_combos.append((total, [top, outer, bottom, shoe]))
    scored_combos.sort(key=lambda c: (-c[0], [p.id if p else "" for p in c[1]]))

    # diversify: skip combos that reuse the same top+bottom pair as an earlier pick
    pool: list[list[Optional[WardrobeItem]]] = []
    seen_pairs: set[tuple[str, str]] = set()
    for _s, combo in scored_combos:
        pair = (combo[0].id if combo[0] else "", combo[2].id if combo[2] else "")
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)
        pool.append(combo)
        if len(pool) >= 6:
            break
    pick = pool[variant % min(len(pool), 5)] if pool else [None, None, None, None]
    top, outer, bottom, shoe = pick
    chosen = [p for p in pick if p is not None]
    accs = _pick_accessories(accessories, chosen, occasion, mood, weather, variant, festive_available)
    return top, outer, bottom, shoe, accs


# --------------------------------------------------------------------------- rating
def _occasion_fit(selected: list[WardrobeItem], occasion: Optional[str]) -> float:
    if not selected:
        return 5.0
    if occasion is None:
        levels = [_level(i) for i in selected if i.category != "Accessories"] or [1.0]
        mean = sum(levels) / len(levels)
        spread = (sum((l - mean) ** 2 for l in levels) / len(levels)) ** 0.5
        return round(_clamp(8.6 - 1.8 * spread, 5.0, 9.0), 1)
    target = OCCASION_TARGET.get(occasion, 1.0)
    total = 0.0
    weight_sum = 0.0
    penalties = 0.0
    for it in selected:
        w = 0.5 if it.category == "Accessories" else 1.0
        total += w * abs(_level(it) - target)
        weight_sum += w
        if _type_pref(it, occasion) <= -1.5 and it.category != "Accessories":
            penalties += 1.2
        elif it.occasion == occasion:
            penalties -= 0.15
    dist = total / weight_sum
    festive_bonus = 0.0
    if occasion == "Ethnic / Festive":
        festive_bonus = 0.8 if any(_is_festive(i) for i in selected) else 0.0
    return round(_clamp(10.0 - 2.2 * dist - penalties + festive_bonus, 3.0, 10.0), 1)


def _silhouette(selected: list[WardrobeItem]) -> float:
    score = 8.4
    tops = [i for i in selected if i.category == "Tops" and not _is_outer(i)]
    outers = [i for i in selected if _is_outer(i)]
    bottoms = [i for i in selected if i.category == "Bottoms"]
    shoes = [i for i in selected if i.category == "Footwear"]
    accs = [i for i in selected if i.category == "Accessories"]
    if not (tops or outers):
        score -= 2.5
    if not bottoms:
        score -= 2.5
    if not shoes:
        score -= 2.0
    if not accs:
        score -= 1.0
    elif len(accs) > 3:
        score -= 0.5
    if len(tops) > 1:
        score -= 0.6
    if len(bottoms) > 1 or len(shoes) > 1:
        score -= 0.8
    if outers and tops:
        score += 0.4
    upper = (outers or tops or [None])[0]
    if upper is not None and bottoms:
        dl = abs(_color_info(upper.color_hex)[2] - _color_info(bottoms[0].color_hex)[2])
        if 0.2 <= dl <= 0.7:
            score += 0.6
        elif dl < 0.1:
            score -= 0.5
    return round(_clamp(score, 3.0, 10.0), 1)


def _advice(
    selected: list[WardrobeItem],
    all_items: Optional[list[WardrobeItem]],
    occasion: Optional[str],
    weather: Optional[Weather],
    breakdown: list[RatingBreakdown],
) -> str:
    weakest = min(breakdown, key=lambda b: b.score).label
    if not selected:
        return "Pick at least a top, a bottom and a pair of shoes so the stylist has something to rate."
    sel_ids = {i.id for i in selected}
    pool = [i for i in _clean(all_items or []) if i.id not in sel_ids]
    cats = {i.category for i in selected}
    occ = occasion or "College / Everyday"
    mood = "Sharp" if occasion == "Formal / Presentation" else "Minimal & Clean"
    festive_available = any(_is_festive(i) for i in pool + selected)

    def best(cat: str, n: int = 1, exclude_outer: bool = True) -> list[WardrobeItem]:
        cands = [i for i in pool if i.category == cat and not (exclude_outer and _is_outer(i))]
        cands.sort(key=lambda i: (-_item_score(i, occ, mood, weather, festive_available), i.id))
        return cands[:n]

    # 1. Missing essentials come first.
    for cat, verb in (("Footwear", "Finish"), ("Bottoms", "Anchor"), ("Tops", "Start")):
        if cat not in cats:
            found = best(cat, 1, exclude_outer=False)
            if found:
                return f"{verb} the outfit with your {found[0].name}."
            return f"Add a {cat.lower().rstrip('s')} piece to complete the outfit."

    t = _temp(weather)
    # 2. Weather-driven suggestions.
    weakest_score = min(b.score for b in breakdown)
    if weakest == "Weather Fit" and weather is not None and t is not None and weakest_score < 8.0:
        if t <= 16:
            layers = sorted(
                [i for i in pool if _is_outer(i)], key=lambda i: (-i.warmth, i.id)
            )
            if layers:
                return f"Layer your {layers[0].name} over this to handle the {weather.temp_c:.0f}°C chill."
        if weather.is_rainy:
            boots = [i for i in pool if i.category == "Footwear" and _ttype(i) == "boots"]
            if boots:
                return f"Swap into your {boots[0].name} so the look survives the rain."
        if t >= 26:
            lights = sorted([i for i in pool if i.category == "Tops" and not _is_outer(i) and i.warmth <= 1], key=lambda i: (i.warmth, i.id))
            if lights:
                return f"Trade the heavier layers for your {lights[0].name} to stay cool in the {weather.temp_c:.0f}°C heat."

    # 3. Occasion mismatch: swap the worst-fitting slot for a better same-category piece.
    if weakest == "Occasion Fit" and occasion and weakest_score < 8.5:
        worst = min(
            (i for i in selected if i.category != "Accessories"),
            key=lambda i: _item_score(i, occ, mood, weather, festive_available),
            default=None,
        )
        if worst is not None:
            options = [i for i in pool if i.category == worst.category and _is_outer(i) == _is_outer(worst)]
            options.sort(key=lambda i: (-_item_score(i, occ, mood, weather, festive_available), i.id))
            if options and _item_score(options[0], occ, mood, weather, festive_available) > _item_score(worst, occ, mood, weather, festive_available):
                return f"Swap the {worst.name} for your {options[0].name} to better suit {occasion}."

    # 4. Color harmony: calm the loudest piece with a neutral of the same slot.
    if weakest == "Color Harmony" and weakest_score < 8.0:
        loud = [i for i in selected if not _color_info(i.color_hex)[3] and i.category != "Accessories"]
        if loud:
            swaps = [i for i in pool if i.category == loud[0].category and _color_info(i.color_hex)[3] and _is_outer(i) == _is_outer(loud[0])]
            swaps.sort(key=lambda i: (-_item_score(i, occ, mood, weather, festive_available), i.id))
            if swaps:
                return f"Calm the palette by swapping the {loud[0].name} for your {swaps[0].name}."

    # 5. Accessories sharpen the silhouette.
    have_types = {_ttype(i) for i in selected if i.category == "Accessories"}
    accs = [i for i in best("Accessories", 4) if _ttype(i) not in have_types]
    if len(accs) >= 2:
        return f"Add your {accs[0].name} and {accs[1].name} to sharpen the silhouette."
    if accs:
        return f"Add your {accs[0].name} to sharpen the silhouette."

    # 6. Otherwise nudge a layer / footwear alternative or confirm the look is balanced.
    if t is not None and 17 <= t <= 24 and not any(_is_outer(i) for i in selected):
        outers = [i for i in best("Tops", 6, exclude_outer=False) if _is_outer(i)]
        if outers:
            return f"Throw your {outers[0].name} over it if the evening turns cooler."
    return "This combination is already well balanced, so wear it with confidence."


def score_outfit(
    selected: list[WardrobeItem],
    occasion: Optional[str],
    weather: Optional[Weather],
    all_items: Optional[list[WardrobeItem]] = None,
) -> OutfitRating:
    weather = _live_weather(weather)
    harmony = harmony_for(selected)
    h = harmony.score if selected else 5.0
    o = _occasion_fit(selected, occasion)
    w = _weather_fit(selected, weather)
    s = _silhouette(selected)
    raw = 0.34 * h + 0.30 * o + 0.18 * w + 0.18 * s
    final = 4.5 + (raw - 3.0) * 0.6 if raw < 5.0 else 6.5 + (raw - 5.0) * (3.1 / 5.0)
    final = round(_clamp(final, 3.0, 9.6), 1)
    breakdown = [
        RatingBreakdown(label="Color Harmony", score=round(h, 1)),
        RatingBreakdown(label="Occasion Fit", score=o),
        RatingBreakdown(label="Weather Fit", score=w),
        RatingBreakdown(label="Silhouette Balance", score=s),
    ]
    advice = _advice(selected, all_items, occasion, weather, breakdown)
    return OutfitRating(score=final, harmony=harmony, breakdown=breakdown, advice=advice)


# --------------------------------------------------------------------------- recommend
def _weather_sentence(weather: Optional[Weather], outer: Optional[WardrobeItem], foot: Optional[WardrobeItem], bottom: Optional[WardrobeItem]) -> str:
    if weather is None:
        return ""
    t = _temp(weather) or weather.temp_c
    desc = weather.description.lower() if weather.description else weather.condition.lower()
    head = f"With {weather.temp_c:.0f}°C and {desc} in {weather.city}"
    if weather.is_rainy:
        bits = []
        if foot is not None and _ttype(foot) == "boots":
            bits.append(f"{foot.name} handle the wet")
        elif foot is not None:
            bits.append(f"{foot.name} is the most rain-tolerant pair available")
        if bottom is not None and _color_info(bottom.color_hex)[2] < 0.35:
            bits.append(f"darker {bottom.name.lower()} hide splashes")
        return f"{head}, " + (" and ".join(bits) if bits else "the look favours practical pieces") + "."
    if t >= 26:
        return f"{head}, the look stays light with no heavy layers."
    if t <= 16:
        if outer is not None:
            return f"{head}, the {outer.name} adds a warm layer."
        return f"{head}, you would normally want a layer, but no clean outerwear is available."
    return f"{head}, a mid-weight combination keeps you comfortable."


def _title(occasion: str, mood: str, weather: Optional[Weather], variant: int) -> str:
    adjs = _TITLE_ADJ[mood]
    adj = adjs[variant % len(adjs)]
    t = _temp(weather)
    if weather is not None and weather.is_rainy:
        adj = "Monsoon"
    elif t is not None and t >= 32:
        adj = "Breezy"
    elif t is not None and t <= 12:
        adj = "Layered"
    return f"{adj} {_TITLE_PLACE[occasion]} {_TITLE_STYLE[mood]}"


def recommend_outfit(items: list[WardrobeItem], req: RecommendRequest, weather: Optional[Weather]) -> Outfit:
    weather = _live_weather(weather)
    clean = _clean(items, req.gender)
    occasion, mood = req.occasion, req.mood
    top, outer, bottom, shoe, accs = _select(clean, occasion, mood, weather, req.variant)
    chosen = [p for p in (top, outer, bottom, shoe, *accs) if p is not None]
    rating = score_outfit(chosen, occasion, weather, clean)

    sentences: list[str] = []
    if not chosen:
        sentences.append("There are no clean pieces in the closet right now, so nothing can be styled yet.")
    else:
        main = [p.name for p in (top, outer, bottom, shoe) if p is not None]
        sentences.append(f"{_join_names(main)} make {_OCCASION_RATIONALE[occasion]}, {_MOOD_RATIONALE[mood]}.")
        if occasion == "Ethnic / Festive":
            if any(_is_festive(p) for p in chosen):
                sentences.append("Your festive pieces lead the look.")
            else:
                sentences.append(
                    "There are no festive pieces such as a kurta or nehru jacket in your closet yet, "
                    "so this uses your most formal clean pieces as a polished stand-in."
                )
        ws = _weather_sentence(weather, outer, shoe, bottom)
        if ws:
            sentences.append(ws)
        if accs:
            sentences.append(f"{_join_names([a.name for a in accs])} {'finishes' if len(accs) == 1 else 'finish'} it off.")
        sentences.append(f"The palette reads as {rating.harmony.scheme.lower()}.")
    oid = "out-" + hashlib.sha1(("|".join(p.id for p in chosen) + f"|{occasion}|{mood}|{req.variant}").encode()).hexdigest()[:10]
    return Outfit(
        id=oid,
        title=_title(occasion, mood, weather, req.variant),
        occasion=occasion,
        mood=mood,
        top=top,
        outerwear=outer,
        bottom=bottom,
        footwear=shoe,
        accessories=accs,
        rationale=" ".join(sentences),
        rating=rating,
        weather=weather,
        source="rules",
    )


# --------------------------------------------------------------------------- trip planning
_TRIP_KINDS: list[tuple[str, tuple[str, ...]]] = [
    ("festive", ("wedding", "festive", "festival", "sangeet", "diwali", "puja", "reception", "mehendi", "haldi", "eid", "navratri")),
    ("formal", ("interview", "conference", "formal", "presentation", "meeting", "seminar", "corporate", "business", "convocation")),
    ("party", ("party", "night out", "club", "birthday", "farewell", "concert")),
    ("everyday", ("tech fest", "techfest", "college", "campus", "hackathon", "fest", "exam", "class", "workshop")),
    ("casual", ("trip", "beach", "vacation", "holiday", "travel", "hike", "trek", "weekend", "goa", "getaway", "road")),
]
_KIND_OCCASION = {
    "festive": "Ethnic / Festive",
    "formal": "Formal / Presentation",
    "party": "Party / Night Out",
    "everyday": "College / Everyday",
    "casual": "College / Everyday",
}
_KIND_LABELS = {
    "festive": ["Travel day", "Welcome event", "Main celebration", "Day-after brunch", "Family lunch"],
    "formal": ["Travel day", "Main session", "Networking dinner", "Day two sessions", "Wrap-up"],
    "party": ["Arrival", "Night out", "Daytime wander", "Dinner plans", "Farewell"],
    "everyday": ["Day one", "Event day", "Workshop day", "Showcase", "Wrap-up"],
    "casual": ["Travel day", "Explore", "Evening out", "Easy day", "Homeward"],
}


def _trip_kind(description: str) -> str:
    text = description.lower()
    for kind, words in _TRIP_KINDS:
        if any(w in text for w in words):
            return kind
    return "casual"


def _day_occasions(kind: str, n: int) -> list[str]:
    primary = _KIND_OCCASION[kind]
    out: list[str] = []
    for d in range(n):
        if kind in ("festive", "formal", "party"):
            out.append("Smart Casual" if d == 0 or d % 3 == 0 and d > 0 else primary)
        elif kind == "casual":
            out.append("Smart Casual" if d % 3 == 2 else "College / Everyday")
        else:
            out.append("Smart Casual" if d % 3 == 2 else "College / Everyday")
    if n >= 2 and kind in ("festive", "formal", "party") and primary not in out:
        out[-1] = primary
    return out


def _diverse_pick(pool: list[WardrobeItem], scorer, count: int, min_count: int = 1) -> list[WardrobeItem]:
    """Greedy pick: strong item scores but penalise near-identical colors."""
    chosen: list[WardrobeItem] = []
    remaining = sorted(pool, key=lambda i: (-scorer(i), i.id))
    floor = (scorer(remaining[0]) - 4.0) if remaining else 0.0
    while remaining and len(chosen) < count:
        def adj(i: WardrobeItem) -> float:
            penalty = sum(1.6 * similarity.color_similarity(i.color_hex, c.color_hex) for c in chosen)
            return scorer(i) - penalty
        nxt = max(remaining, key=lambda i: (adj(i), -ord(i.id[-1]) if i.id else 0))
        if len(chosen) >= min_count and (scorer(nxt) < floor or scorer(nxt) < -1.0):
            break
        chosen.append(nxt)
        remaining.remove(nxt)
    return chosen


def plan_trip(items: list[WardrobeItem], req: TripRequest, weather: Optional[Weather]) -> PackingPlan:
    weather = _live_weather(weather)
    clean = _clean(items)
    kind = _trip_kind(req.description)
    main_occ = _KIND_OCCASION[kind]
    mood = {"party": "Bold", "formal": "Sharp", "festive": "Sharp", "everyday": "Minimal & Clean", "casual": "Minimal & Clean"}[kind]
    festive_available = any(_is_festive(i) for i in clean)
    t = _temp(weather)

    def scorer(i: WardrobeItem) -> float:
        return _item_score(i, main_occ, mood, weather, festive_available)

    all_tops = [i for i in clean if i.category == "Tops"]
    base_tops = [i for i in all_tops if not _is_outer(i)] or all_tops
    outers = [i for i in all_tops if _is_outer(i) and i not in base_tops]
    bottoms = [i for i in clean if i.category == "Bottoms"]
    shoes = [i for i in clean if i.category == "Footwear"]
    accs = [i for i in clean if i.category == "Accessories"]

    n_tops = 2 if req.days <= 2 else 3
    cap_tops = _diverse_pick(base_tops, scorer, n_tops, min_count=2)
    cap_bottoms = _diverse_pick(bottoms, scorer, 2)
    cap_shoes = _diverse_pick(shoes, scorer, 2 if req.days >= 3 else 1)
    cap_accs = _diverse_pick(accs, scorer, 2)
    cap_outer: list[WardrobeItem] = []
    needs_layer = (t is not None and t <= 20) or bool(weather and weather.is_rainy)
    hot = t is not None and t >= 26
    if outers and (needs_layer or (t is None and kind in ("party", "formal"))):
        pool = [o for o in outers if not (hot and o.warmth >= 3)]
        cap_outer = _diverse_pick(pool, scorer, 1)

    capsule = cap_tops + cap_outer + cap_bottoms + cap_shoes + cap_accs
    # Trim to 8 pieces while keeping the essentials (>=2 tops, 1 bottom, 1 shoe, 1 accessory).
    while len(capsule) > 8:
        if len(cap_accs) > 1:
            capsule.remove(cap_accs.pop())
        elif len(cap_shoes) > 1:
            capsule.remove(cap_shoes.pop())
        elif len(cap_tops) > 2:
            capsule.remove(cap_tops.pop())
        else:
            capsule.remove(cap_bottoms.pop())
    capsule_ids = {i.id for i in capsule}

    # Build day outfits from capsule pieces only.
    n_outfits = max(3, req.days)
    occasions = _day_occasions(kind, n_outfits)
    labels = _KIND_LABELS[kind]
    use_count: dict[str, int] = {}
    used_pairs: set[tuple[str, str, str]] = set()
    packing: list[PackingOutfit] = []
    for d in range(n_outfits):
        occ = occasions[d]
        day_scorer = lambda i, o=occ: _item_score(i, o, mood, weather, festive_available)  # noqa: E731
        best_combo: Optional[list[WardrobeItem]] = None
        best_val = -1e9
        top_pool = [i for i in capsule if i.category == "Tops" and not _is_outer(i)] or [i for i in capsule if i.category == "Tops"]
        outer_pool: list[Optional[WardrobeItem]] = [None] + [i for i in capsule if _is_outer(i) and i not in top_pool]
        bottom_pool = [i for i in capsule if i.category == "Bottoms"] or [None]
        shoe_pool = [i for i in capsule if i.category == "Footwear"] or [None]
        for top, outer, bottom, shoe in itertools.product(top_pool or [None], outer_pool, bottom_pool, shoe_pool):
            parts = [p for p in (top, outer, bottom, shoe) if p is not None]
            if not parts:
                continue
            val = sum(day_scorer(p) for p in parts) + _combo_extra(parts, mood) + 0.25 * _weather_fit(parts, weather)
            if outer is not None:
                val += _outer_policy(weather, occ, mood)[2]
            for p in parts:
                val -= 1.3 * use_count.get(p.id, 0)
            key = (top.id if top else "", bottom.id if bottom else "", shoe.id if shoe else "")
            if key in used_pairs:
                val -= 6
            if val > best_val:
                best_val, best_combo = val, parts
        combo = best_combo or []
        used_pairs.add((
            next((i.id for i in combo if i.category == "Tops" and not _is_outer(i)), ""),
            next((i.id for i in combo if i.category == "Bottoms"), ""),
            next((i.id for i in combo if i.category == "Footwear"), ""),
        ))
        for p in combo:
            use_count[p.id] = use_count.get(p.id, 0) + 1
        day_acc = _pick_accessories([i for i in capsule if i.category == "Accessories"], combo, occ, mood, weather, d, festive_available)[:2]
        combo = combo + day_acc
        ids = [i.id for i in combo if i.id in capsule_ids]
        names = [i.name for i in combo if i.category != "Accessories"]
        note = f"{_join_names(names)}" + (f", finished with {_join_names([a.name for a in day_acc])}" if day_acc else "") + "."
        # Short trips still get >= 3 looks: spread them over the real days (e.g. 2 days -> day 1, 1, 2)
        # instead of inventing a "Day 3" that is not part of the trip.
        day = d * req.days // n_outfits + 1 if n_outfits > req.days else d + 1
        packing.append(PackingOutfit(day=day, label=labels[d % len(labels)], item_ids=ids, note=note))

    tips: list[str] = []
    if weather is not None:
        if weather.is_rainy:
            tips.append(f"Rain is forecast in {weather.city} ({weather.temp_c:.0f}°C), so wear your sturdiest shoes while travelling and pack a light rain layer.")
        elif (t or 0) >= 26:
            tips.append(f"Expect {weather.temp_c:.0f}°C in {weather.city}: keep fabrics light and leave heavy layers at home.")
        elif (t or 99) <= 16:
            tips.append(f"It is only {weather.temp_c:.0f}°C in {weather.city}, so layer up and keep a warm piece in your carry-on.")
        else:
            tips.append(f"{weather.temp_c:.0f}°C and {weather.description.lower()} in {weather.city} suits mid-weight pieces you can add or remove.")
    if kind in ("festive",) and not festive_available:
        tips.append("None of your clean pieces are festive, so the main-event outfit uses your most formal items; consider borrowing or buying a kurta.")
    tips.append(f"Every outfit is built from the same {len(capsule)} pieces, so mix and match instead of packing extras.")
    shoe_names = [s.name for s in cap_shoes]
    if shoe_names:
        tips.append(f"Wear your bulkiest pair ({shoe_names[0]}) while travelling to save luggage space.")
    if len(tips) < 3:
        tips.append("Roll tops and fold trousers on the seams to keep everything crease-free.")
    tips = tips[:4]

    title = req.description.strip().rstrip(".")
    title = (title[:42].rstrip() + "…") if len(title) > 44 else title
    title = f"{title[:1].upper()}{title[1:]} Capsule"
    summary = (
        f"{'An' if len(capsule) == 8 else 'A'} {len(capsule)}-piece capsule of clean items covering {req.days} day{'s' if req.days != 1 else ''}, "
        f"mixed into {len(packing)} outfits for {main_occ.lower()}."
    )
    return PackingPlan(title=title, summary=summary, items=capsule, outfits=packing, weather=weather, tips=tips, source="rules")


# --------------------------------------------------------------------------- shopping
_PARTNERS = {
    "Tops": ["Bottoms", "Footwear", "Accessories"],
    "Bottoms": ["Tops", "Footwear", "Accessories"],
    "Footwear": ["Bottoms", "Tops", "Accessories"],
    "Accessories": ["Tops", "Bottoms", "Footwear"],
}


def _pair_score(new_hex: str, new_level: float, other: WardrobeItem) -> tuple[float, str]:
    scheme, hscore, _ = analyze_harmony([new_hex, other.color_hex])
    fdiff = abs(new_level - _level(other))
    score = 0.65 * hscore + 0.35 * _clamp(10.0 - 3.0 * fdiff, 2.0, 10.0)
    if fdiff <= 0.5:
        form = "matching formality"
    elif fdiff <= 1.0:
        form = "a close formality level"
    else:
        form = "a bit of a dress-code contrast"
    return score, f"{scheme} with your {other.color.lower()} piece, plus {form}."


def analyze_purchase(detected: DetectedItem, items: list[WardrobeItem]) -> ShoppingAnalysis:
    similar = similarity.find_similar(items, f"{detected.name} {detected.type}", color=detected.color_hex, category=detected.category)
    is_dup, message, dupes = similarity.duplicate_message(similar)
    dup_alert = DuplicateAlert(is_duplicate=is_dup, message=message, similar_items=dupes)

    clean = _clean(items) or items
    level = FORMALITY_LEVEL.get(detected.formality, 1.0)
    pairs: list[ShoppingPair] = []
    pair_scores: list[float] = []
    per_cat_best: list[float] = []
    for cat in _PARTNERS[detected.category]:
        pool = [i for i in clean if i.category == cat]
        if not pool:
            per_cat_best.append(0.0)
            continue
        scored = sorted(((_pair_score(detected.color_hex, level, i), i) for i in pool), key=lambda p: (-p[0][0], p[1].id))
        take = 2 if (cat == "Tops" and detected.category == "Bottoms") else 1
        for (sc, reason), it in scored[:take]:
            pairs.append(ShoppingPair(item=it, reason=reason))
            pair_scores.append(sc)
        per_cat_best.append(scored[0][0][0])
    good = sum(1 for _ in [s for s in pair_scores if s >= 7.0])
    coverage = good / max(1, len(pair_scores))
    avg = sum(per_cat_best) / max(1, len(per_cat_best))
    compat = int(round(_clamp(avg * 8.2 + coverage * 18, 0, 100)))
    if not pairs:
        summary = "Your closet has no clean pieces to pair this with yet."
    else:
        names = _join_names([p.item.name for p in pairs[:3]])
        summary = f"This would pair with {good} of {len(pairs)} suggested closet pieces, notably {names}."

    if is_dup and (len(dupes) >= 2 or (similar and similar[0][1] >= 0.85)):
        verdict, reason = "Skip", f"{message} Buying another adds little new to your rotation."
    elif is_dup:
        verdict, reason = "Consider", f"{message} It only makes sense if yours is worn out or you need a spare."
    elif compat >= 70:
        verdict, reason = "Buy", f"It is new to your closet and works with {good} pieces you already own."
    elif compat >= 50:
        verdict, reason = "Consider", "It is not a duplicate, but only a few of your pieces match it well."
    else:
        verdict, reason = "Skip", "It is hard to pair with what you already own, so it would likely sit unworn."
    return ShoppingAnalysis(
        detected=detected,
        duplicate_alert=dup_alert,
        compatibility=Compatibility(score=compat, pairs=pairs, summary=summary),
        verdict=verdict,
        verdict_reason=reason,
        image_url=None,
        source="rules",
    )


# --------------------------------------------------------------------------- heuristic detection
# type -> (category, formality, season, occasion, warmth)
_TYPE_DEFAULTS: dict[str, tuple[str, str, str, str, int]] = {
    "T-Shirt": ("Tops", "Casual", "Summer", "College / Everyday", 1),
    "Polo": ("Tops", "Smart Casual", "Summer", "Smart Casual", 1),
    "Shirt": ("Tops", "Smart Casual", "All-Season", "Smart Casual", 1),
    "Hoodie": ("Tops", "Athleisure", "Winter", "College / Everyday", 4),
    "Sweatshirt": ("Tops", "Casual", "Winter", "College / Everyday", 3),
    "Sweater": ("Tops", "Smart Casual", "Winter", "Smart Casual", 3),
    "Overshirt": ("Tops", "Casual", "Spring/Autumn", "College / Everyday", 3),
    "Jacket": ("Tops", "Smart Casual", "Winter", "Party / Night Out", 3),
    "Coat": ("Tops", "Formal", "Winter", "Formal / Presentation", 4),
    "Blazer": ("Tops", "Formal", "All-Season", "Formal / Presentation", 2),
    "Blouse": ("Tops", "Smart Casual", "All-Season", "Smart Casual", 1),
    "Knit Top": ("Tops", "Casual", "All-Season", "College / Everyday", 2),
    "Cami": ("Tops", "Smart Casual", "Summer", "Party / Night Out", 0),
    "Kurta": ("Tops", "Festive", "All-Season", "Ethnic / Festive", 1),
    "Kurti": ("Tops", "Festive", "All-Season", "Ethnic / Festive", 1),
    "Jeans": ("Bottoms", "Casual", "All-Season", "College / Everyday", 2),
    "Trousers": ("Bottoms", "Formal", "All-Season", "Formal / Presentation", 2),
    "Chinos": ("Bottoms", "Smart Casual", "All-Season", "Smart Casual", 2),
    "Palazzo": ("Bottoms", "Festive", "All-Season", "Ethnic / Festive", 1),
    "Skirt": ("Bottoms", "Smart Casual", "All-Season", "Smart Casual", 1),
    "Joggers": ("Bottoms", "Athleisure", "All-Season", "College / Everyday", 2),
    "Cargo Pants": ("Bottoms", "Casual", "All-Season", "College / Everyday", 2),
    "Shorts": ("Bottoms", "Casual", "Summer", "College / Everyday", 0),
    "Sneakers": ("Footwear", "Casual", "All-Season", "College / Everyday", 1),
    "Boots": ("Footwear", "Smart Casual", "Winter", "Smart Casual", 3),
    "Loafers": ("Footwear", "Smart Casual", "All-Season", "Smart Casual", 1),
    "Heels": ("Footwear", "Smart Casual", "Summer", "Party / Night Out", 0),
    "Juttis": ("Footwear", "Festive", "All-Season", "Ethnic / Festive", 1),
    "Sandals": ("Footwear", "Casual", "Summer", "College / Everyday", 0),
    "Sunglasses": ("Accessories", "Casual", "Summer", "Smart Casual", 0),
    "Watch": ("Accessories", "Smart Casual", "All-Season", "Smart Casual", 0),
    "Tie": ("Accessories", "Formal", "All-Season", "Formal / Presentation", 0),
    "Belt": ("Accessories", "Smart Casual", "All-Season", "Formal / Presentation", 0),
    "Bag": ("Accessories", "Casual", "All-Season", "College / Everyday", 0),
    "Tote Bag": ("Accessories", "Smart Casual", "All-Season", "Formal / Presentation", 0),
    "Crossbody Bag": ("Accessories", "Casual", "All-Season", "College / Everyday", 0),
    "Necklace": ("Accessories", "Smart Casual", "All-Season", "Party / Night Out", 0),
    "Earrings": ("Accessories", "Festive", "All-Season", "Ethnic / Festive", 0),
    "Dupatta": ("Accessories", "Festive", "All-Season", "Ethnic / Festive", 1),
    "Cap": ("Accessories", "Casual", "Summer", "College / Everyday", 0),
}
# Priority-ordered keyword patterns (first match wins within a category filter).
_KEYWORDS: list[tuple[str, str]] = [
    (r"suit|blazer|tuxedo", "Blazer"),
    (r"trench|overcoat|\bcoat\b", "Coat"),
    (r"jacket|bomber|parka|windcheater|puffer", "Jacket"),
    (r"hoodie|hoody", "Hoodie"),
    (r"sweatshirt", "Sweatshirt"),
    (r"knit top|ribbed", "Knit Top"),
    (r"sweater|jumper|cardigan|knit|pullover", "Sweater"),
    (r"overshirt|flannel", "Overshirt"),
    (r"kurti", "Kurti"),
    (r"kurta|sherwani", "Kurta"),
    (r"blouse|wrap top", "Blouse"),
    (r"cami|camisole", "Cami"),
    (r"polo", "Polo"),
    (r"\btee\b|\btees\b|tshirt|t-shirt|graphic", "T-Shirt"),
    (r"shirt|oxford|chambray|button", "Shirt"),
    (r"palazzo", "Palazzo"),
    (r"skirt", "Skirt"),
    (r"jeans|denim", "Jeans"),
    (r"joggers|sweatpants|trackpants|track pants", "Joggers"),
    (r"chino", "Chinos"),
    (r"cargo", "Cargo Pants"),
    (r"trouser|pants|slacks", "Trousers"),
    (r"shorts", "Shorts"),
    (r"jutti", "Juttis"),
    (r"heel", "Heels"),
    (r"sneaker|trainer|running|shoes?\b", "Sneakers"),
    (r"boot", "Boots"),
    (r"loafer", "Loafers"),
    (r"sandal|slides|flip", "Sandals"),
    (r"sunglass|shades|glasses", "Sunglasses"),
    (r"watch", "Watch"),
    (r"necklace|chain|pendant", "Necklace"),
    (r"earring|stud", "Earrings"),
    (r"dupatta|stole", "Dupatta"),
    (r"\btie\b|necktie", "Tie"),
    (r"belt", "Belt"),
    (r"tote", "Tote Bag"),
    (r"crossbody|sling", "Crossbody Bag"),
    (r"backpack|bag|satchel", "Bag"),
    (r"\bcap\b|beanie|\bhat\b", "Cap"),
]
_COLOR_WORDS = {
    "black": "Black", "charcoal": "Charcoal", "grey": "Grey", "gray": "Grey", "white": "White", "ivory": "Ivory",
    "cream": "Ivory", "beige": "Beige", "khaki": "Khaki", "tan": "Tan", "camel": "Camel", "brown": "Brown",
    "rust": "Rust", "burgundy": "Burgundy", "maroon": "Burgundy", "red": "Red", "pink": "Pink", "blush": "Blush",
    "orange": "Orange", "mustard": "Mustard", "yellow": "Yellow", "gold": "Gold", "olive": "Olive", "sage": "Sage",
    "green": "Green", "teal": "Teal", "navy": "Navy", "indigo": "Indigo", "blue": "Blue", "lavender": "Lavender",
    "purple": "Purple", "silver": "Silver",
}
_NAME_NOUN = {
    "T-Shirt": "Tee", "Cargo Pants": "Cargo Pants", "Sneakers": "Sneakers", "Jeans": "Jeans",
}


def _normalise_filename(hint: str) -> str:
    text = re.sub(r"\.[A-Za-z0-9]{2,5}$", "", hint or "").lower()
    text = re.sub(r"t[-_ ]?shirt", " tee ", text)
    text = re.sub(r"[_\-.]+", " ", text)
    return f" {text} "


def _hint_type(text: str, categories: Optional[set[str]] = None) -> Optional[str]:
    for pattern, typ in _KEYWORDS:
        if categories and _TYPE_DEFAULTS[typ][0] not in categories:
            continue
        if re.search(pattern, text):
            return typ
    return None


def _hint_color(text: str) -> Optional[str]:
    for word in re.findall(r"[a-z]+", text):
        if word in _COLOR_WORDS:
            return _COLOR_WORDS[word]
    # "light blue"
    return None


def _hint_color_before(text: str, typ: str) -> Optional[str]:
    """Color word placed right before a garment keyword, e.g. 'brown jacket' -> Brown."""
    for pattern, t in _KEYWORDS:
        if t != typ:
            continue
        m = re.search(pattern, text)
        if m:
            words = re.findall(r"[a-z]+", text[: m.start()])[-2:]
            for word in reversed(words):
                if word in _COLOR_WORDS:
                    return _COLOR_WORDS[word]
        return None
    return None


def _floor_colors(img: Image.Image) -> list[tuple[int, int, int]]:
    """Ground/floor colors sampled at the far left/right of the lower image band (where shoes rarely are)."""
    w, h = img.size
    px = img.load()
    samples = [px[x, y] for y in range(int(h * 0.78), h, 2) for x in list(range(0, max(2, int(w * 0.18)), 2)) + list(range(int(w * 0.82), w, 2))]
    if not samples:
        return []
    bins: dict[tuple[int, int, int], list[tuple[int, int, int]]] = {}
    for sm in samples:
        bins.setdefault(_bin_key(sm), []).append(sm)
    group = max(bins.values(), key=len)
    return [_mean(group)] if len(group) / len(samples) >= 0.3 else []


def _pattern_for(typ: str) -> str:
    return "|".join(p for p, t in _KEYWORDS if t == typ)


def _rgb_dist(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    rm = (a[0] + b[0]) / 2
    dr, dg, db = a[0] - b[0], a[1] - b[1], a[2] - b[2]
    return ((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) ** 0.5


def _bin_key(px: tuple[int, int, int], step: int = 28) -> tuple[int, int, int]:
    return px[0] // step, px[1] // step, px[2] // step


def _mean(pixels: list[tuple[int, int, int]]) -> tuple[int, int, int]:
    n = max(1, len(pixels))
    return (
        int(sum(p[0] for p in pixels) / n),
        int(sum(p[1] for p in pixels) / n),
        int(sum(p[2] for p in pixels) / n),
    )


def _background_colors(img: Image.Image) -> list[tuple[int, int, int]]:
    """Dominant colors found along the image border (<=2), only when they cover a big share of it."""
    w, h = img.size
    px = img.load()
    bw, bh = max(2, int(w * 0.05)), max(2, int(h * 0.05))
    samples: list[tuple[int, int, int]] = []
    for x in range(0, w, 2):
        for y in list(range(0, bh)) + list(range(h - bh, h)):
            samples.append(px[x, y])
    for y in range(bh, h - bh, 2):
        for x in list(range(0, bw)) + list(range(w - bw, w)):
            samples.append(px[x, y])
    if not samples:
        return []
    bins: dict[tuple[int, int, int], list[tuple[int, int, int]]] = {}
    for s in samples:
        bins.setdefault(_bin_key(s), []).append(s)
    ordered = sorted(bins.values(), key=len, reverse=True)
    out: list[tuple[int, int, int]] = []
    for group in ordered[:2]:
        if len(group) / len(samples) >= 0.22:
            out.append(_mean(group))
    return out


def _is_bg(p: tuple[int, int, int], bgs: list[tuple[int, int, int]]) -> bool:
    return any(_rgb_dist(p, b) < 70 for b in bgs)


def _region_color(img: Image.Image, box: tuple[float, float, float, float], bgs: list[tuple[int, int, int]], prefer_accent: bool = False) -> str:
    """Dominant non-background color of a normalized (x0, y0, x1, y1) region."""
    w, h = img.size
    region = img.crop((int(box[0] * w), int(box[1] * h), max(int(box[0] * w) + 1, int(box[2] * w)), max(int(box[1] * h) + 1, int(box[3] * h))))
    region.thumbnail((48, 48))
    pixels = list(region.getdata())
    kept = [p for p in pixels if not _is_bg(p, bgs)]
    if len(kept) < max(12, 0.12 * len(pixels)):
        kept = pixels
    bins: dict[tuple[int, int, int], list[tuple[int, int, int]]] = {}
    for p in kept:
        bins.setdefault(_bin_key(p), []).append(p)
    top_bin = max(bins.values(), key=len)
    if prefer_accent and colorsys.rgb_to_hls(*(c / 255 for c in _mean(top_bin)))[2] > 0.25 and hue_of(similarity.rgb_to_hex(_mean(top_bin)))[1] < 0.12:
        # A pale, desaturated winner is most likely the floor; prefer a dark or saturated cluster of real size.
        for group in sorted(bins.values(), key=len, reverse=True)[1:]:
            _h, sat, light = hue_of(similarity.rgb_to_hex(_mean(group)))
            if len(group) >= 0.12 * len(kept) and (sat > 0.25 or light < 0.25):
                top_bin = group
                break
    center = _mean(top_bin)
    members = [p for p in kept if _rgb_dist(p, center) < 90]
    return similarity.rgb_to_hex(_mean(members or top_bin))


def _foreground_bbox(img: Image.Image, bgs: list[tuple[int, int, int]]) -> list[float]:
    if not bgs:
        return [0.08, 0.06, 0.84, 0.88]
    small = img.copy()
    small.thumbnail((64, 64))
    w, h = small.size
    px = small.load()
    cols = [0] * w
    rows = [0] * h
    for y in range(h):
        for x in range(w):
            if not _is_bg(px[x, y], bgs):
                cols[x] += 1
                rows[y] += 1
    xs = [x for x in range(w) if cols[x] >= 0.08 * h]
    ys = [y for y in range(h) if rows[y] >= 0.08 * w]
    if not xs or not ys or (xs[-1] - xs[0]) < 0.2 * w or (ys[-1] - ys[0]) < 0.2 * h:
        return [0.08, 0.06, 0.84, 0.88]
    x0, x1 = max(0.0, xs[0] / w - 0.02), min(1.0, (xs[-1] + 1) / w + 0.02)
    y0, y1 = max(0.0, ys[0] / h - 0.02), min(1.0, (ys[-1] + 1) / h + 0.02)
    return [round(x0, 3), round(y0, 3), round(x1 - x0, 3), round(y1 - y0, 3)]


def _item_name(color: str, typ: str, text: str) -> str:
    noun = _NAME_NOUN.get(typ, typ)
    prefix = ""
    if typ == "T-Shirt":
        if "crew" in text:
            prefix = "Crew-Neck "
        elif "graphic" in text:
            prefix = "Graphic "
    if typ == "Blazer" and "suit" in text:
        noun = "Suit Jacket"
    if typ == "Jeans" and "denim" in text and "jeans" not in text:
        noun = "Denim Jeans"
    return f"{color} {prefix}{noun}".strip()


def _hint_fit(text: str, typ: str) -> str:
    if any(w in text for w in ("extra oversized", "extra-oversized", "baggy", "super boxy", "mega")):
        return "extra-oversized"
    if any(w in text for w in ("oversized", "relaxed", "wide leg", "wide-leg", "drop shoulder", "palazzo", "cargo")):
        return "oversized"
    if any(w in text for w in ("fitted", "slim", "skinny", "tailored", "ribbed", "wrap", "cami")):
        return "fitted"
    if typ in ("Cami", "Blouse", "Knit Top"):
        return "fitted"
    if typ in ("Palazzo", "Cargo Pants"):
        return "oversized"
    return "regular"


def _make_detected(typ: str, hex_color: str, text: str, bbox: Optional[list[float]], confidence: float, color_name: Optional[str] = None) -> DetectedItem:
    category, formality, season, occasion, warmth = _TYPE_DEFAULTS[typ]
    name_color = color_name or nearest_color_name(hex_color)
    return DetectedItem(
        temp_id=f"tmp-{uuid.uuid4().hex[:8]}",
        name=_item_name(name_color, typ, text),
        category=category,  # type: ignore[arg-type]
        type=typ,
        color=name_color,
        color_hex=hex_color.upper(),
        formality=formality,  # type: ignore[arg-type]
        season=season,  # type: ignore[arg-type]
        occasion=occasion,  # type: ignore[arg-type]
        warmth=warmth,
        fit=_hint_fit(text, typ),  # type: ignore[arg-type]
        confidence=confidence,
        bbox=bbox,
    )


def heuristic_detect(img: Image.Image, mode: str, filename_hint: str = "") -> ScanResult:
    """Offline clothing detection from pixel colors, region heuristics and filename keywords."""
    rgb = img.convert("RGB")
    w, h = rgb.size
    work = rgb.copy()
    work.thumbnail((240, 240))
    text = _normalise_filename(filename_hint)
    if mode in ("single", "outfit"):
        resolved = mode
    elif "outfit" in text or " look " in text:
        resolved = "outfit"
    else:
        hinted_cats = {_TYPE_DEFAULTS[t][0] for _, t in _KEYWORDS if re.search(_pattern_for(t), text)}
        resolved = "single" if len(hinted_cats) == 1 and h / max(1, w) <= 2.0 and "wearing" not in text and "model" not in text else ("outfit" if h / max(1, w) > 1.25 else "single")
    bgs = _background_colors(work)
    items: list[DetectedItem] = []

    if resolved == "single":
        typ = _hint_type(text) or "T-Shirt"
        bbox = _foreground_bbox(work, bgs)
        cx0, cy0, bw, bh = bbox
        inner = (cx0 + bw * 0.15, cy0 + bh * 0.15, cx0 + bw * 0.85, cy0 + bh * 0.85)
        hex_color = _region_color(work, inner, bgs)
        color_hint = _hint_color(text)
        color_name = None
        if color_hint:
            hex_color = similarity.NAMED_COLORS[color_hint]
            color_name = color_hint
        items.append(_make_detected(typ, hex_color, text, bbox, 0.66 if filename_hint else 0.55, color_name))
        notes = "Offline heuristic: the main item was found from its dominant color and filename hints."
    else:
        top_type = _hint_type(text, {"Tops"}) or "Shirt"
        bottom_type = _hint_type(text, {"Bottoms"}) or ("Trousers" if top_type == "Blazer" else "Jeans" if "denim" in text else "Chinos" if top_type in ("Shirt", "Polo") else "Jeans")
        foot_type = _hint_type(text, {"Footwear"}) or ("Loafers" if top_type == "Blazer" else "Sneakers")
        regions = [
            (top_type, (0.28, 0.20, 0.72, 0.46), [0.2, 0.16, 0.6, 0.34]),
            (bottom_type, (0.32, 0.52, 0.68, 0.80), [0.24, 0.48, 0.52, 0.36]),
            (foot_type, (0.30, 0.85, 0.70, 0.98), [0.22, 0.82, 0.56, 0.16]),
        ]
        floor = _floor_colors(work)
        for idx, (typ, box, bbox) in enumerate(regions):
            hint = _hint_color_before(text, typ)
            if hint:
                hex_color, color_name = similarity.NAMED_COLORS[hint], hint
            else:
                hex_color = _region_color(work, box, bgs + (floor if idx == 2 else []), prefer_accent=idx == 2)
                color_name = None
            items.append(_make_detected(typ, hex_color, text, bbox, 0.5 if not filename_hint else 0.58, color_name))
        notes = "Offline heuristic: the outfit was split into top, bottom and shoe regions and colors were sampled from each."
    notes += " Add a Gemini API key for real item-by-item detection that ignores background clutter."
    return ScanResult(mode=resolved, items=items, image_url=None, source="fallback", notes=notes)  # type: ignore[arg-type]
