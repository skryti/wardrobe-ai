"""Gemini-powered vision + styling with guaranteed rule-based fallbacks.

Every public coroutine here NEVER raises: if the API key is missing, the request fails, the model
returns something unusable, or validation rejects the answer, the stylist fallback is returned
instead. Structured output uses simple Pydantic schemas (plain str/int/float/list) and the values
are coerced into the app's allowed constant lists in Python.
"""
from __future__ import annotations

import asyncio
import difflib
import hashlib
import io
import logging
import random
import re
import uuid
from typing import Any, Optional, TypeVar

from PIL import Image
from pydantic import BaseModel, Field

import config
from models import (
    CATEGORIES,
    FITS,
    FORMALITIES,
    OCCASIONS,
    SEASONS,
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
from services import ai_cache, similarity, stylist

logger = logging.getLogger(__name__)

try:  # the SDK is optional at import time so the API can still boot without it
    from google import genai
    from google.genai import errors, types

    _SDK_AVAILABLE = True
except Exception as exc:  # noqa: BLE001
    genai = None  # type: ignore[assignment]
    errors = None  # type: ignore[assignment]
    types = None  # type: ignore[assignment]
    _SDK_AVAILABLE = False
    logger.warning("google-genai is not importable (%s); Gemini features disabled.", exc)

T = TypeVar("T", bound=BaseModel)

_RETRY_CODES = {429, 500, 503}
_MAX_RETRIES = 3
_REQUEST_TIMEOUT_MS = 60_000

_client: Any = None
_client_key: str = ""
_last_error: Optional[str] = None


# --------------------------------------------------------------------------- response schemas
class ScanItemSchema(BaseModel):
    name: str = Field(description="Short product-style name, e.g. 'Navy Slim Chinos'")
    category: str = Field(description="One of: Tops, Bottoms, Footwear, Accessories")
    type: str = Field(description="Garment type, e.g. T-Shirt, Shirt, Hoodie, Jacket, Jeans, Trousers, Chinos, Sneakers, Boots, Watch, Belt, Sunglasses, Bag")
    color: str = Field(description="Plain color name, e.g. Navy, Olive, Light Blue")
    color_hex: str = Field(description="Dominant color of the garment itself as #RRGGBB")
    formality: str = Field(description="One of: Casual, Smart Casual, Formal, Athleisure, Festive")
    season: str = Field(description="One of: All-Season, Summer, Winter, Monsoon, Spring/Autumn")
    occasion: str = Field(description="One of: College / Everyday, Smart Casual, Party / Night Out, Formal / Presentation, Ethnic / Festive")
    warmth: int = Field(description="0 (very light) to 5 (very warm)")
    fit: str = Field(description="Garment fit/silhouette: one of fitted, regular, oversized, extra-oversized")
    confidence: float = Field(description="0.0 to 1.0")
    box_2d: list[int] = Field(description="Bounding box [ymin, xmin, ymax, xmax] scaled 0-1000")


class ScanSchema(BaseModel):
    items: list[ScanItemSchema]
    notes: str = Field(description="One short sentence about what was detected")


class RatingSchema(BaseModel):
    score: float = Field(description="Overall 0-10 with one decimal")
    harmony_scheme: str = Field(description="e.g. Neutral Monochrome, Tonal Neutrals + Accent, Complementary, Analogous, High Contrast")
    harmony_score: float
    harmony_notes: str
    occasion_fit: float
    weather_fit: float
    silhouette_balance: float
    advice: str = Field(description="Exactly one sentence of styling advice naming concrete closet items")


class OutfitSchema(BaseModel):
    title: str = Field(description="Evocative 3-4 word outfit title")
    top_id: str
    outerwear_id: str = Field(description="Item id or empty string when no layer is needed")
    bottom_id: str
    footwear_id: str
    accessory_ids: list[str]
    rationale: str = Field(description="2-3 sentences explaining the choices")
    rating: RatingSchema


class TripOutfitSchema(BaseModel):
    day: int
    label: str
    item_ids: list[str]
    note: str


class TripSchema(BaseModel):
    title: str
    summary: str
    item_ids: list[str] = Field(description="The 5-8 capsule item ids")
    outfits: list[TripOutfitSchema]
    tips: list[str]


class PurchasePairSchema(BaseModel):
    item_id: str
    reason: str


class PurchaseSchema(BaseModel):
    item: ScanItemSchema
    duplicate_ids: list[str] = Field(description="Closet item ids that are near-duplicates of the product")
    duplicate_message: str
    pairs: list[PurchasePairSchema]
    compatibility_score: int = Field(description="0-100")
    compatibility_summary: str
    verdict: str = Field(description="One of: Buy, Consider, Skip")
    verdict_reason: str


# --------------------------------------------------------------------------- client plumbing
def is_configured() -> bool:
    return _SDK_AVAILABLE and bool(config.GEMINI_API_KEY)


def last_error() -> Optional[str]:
    """Human-readable description of the most recent Gemini failure (None after a success)."""
    return _last_error


def _get_client() -> Any:
    global _client, _client_key
    key = config.GEMINI_API_KEY
    if _client is None or _client_key != key:
        _client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=_REQUEST_TIMEOUT_MS))
        _client_key = key
    return _client


def _reset_client() -> None:
    global _client, _client_key
    _client, _client_key = None, ""


def _set_error(msg: Optional[str]) -> None:
    global _last_error
    _last_error = msg


def _img_bytes(img: Image.Image, max_side: int = 1280) -> bytes:
    rgb = img.convert("RGB")
    if max(rgb.size) > max_side:
        rgb = rgb.copy()
        rgb.thumbnail((max_side, max_side), Image.LANCZOS)
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=86)
    return buf.getvalue()


async def _generate(task: str, contents: list[Any], schema: type[T], cache_parts: list[Any], temperature: float = 0.3) -> Optional[T]:
    """Call Gemini with structured output. Returns the parsed schema or None (never raises)."""
    if not is_configured():
        return None
    key = ai_cache.make_key(task, config.GEMINI_MODEL, *cache_parts)
    cached = ai_cache.cache_get(key)
    if cached is not None:
        try:
            return schema.model_validate(cached)
        except Exception:  # noqa: BLE001
            logger.warning("Ignoring invalid cached Gemini response for %s", task)

    try:
        client = _get_client()
        gen_config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema,
            temperature=temperature,
        )
    except Exception as exc:  # noqa: BLE001
        _set_error(f"Could not initialise Gemini client: {exc}")
        logger.warning("Gemini client setup failed: %s", exc)
        return None

    for attempt in range(_MAX_RETRIES + 1):
        try:
            resp = await client.aio.models.generate_content(model=config.GEMINI_MODEL, contents=contents, config=gen_config)
            parsed = getattr(resp, "parsed", None)
            if not isinstance(parsed, schema):
                text = getattr(resp, "text", None)
                if not text:
                    raise ValueError("Gemini returned an empty response")
                parsed = schema.model_validate_json(text)
            ai_cache.cache_set(key, parsed.model_dump())
            _set_error(None)
            return parsed
        except errors.APIError as exc:
            code = getattr(exc, "code", None)
            if code in _RETRY_CODES and attempt < _MAX_RETRIES:
                delay = (2 ** attempt) + random.uniform(0, 0.5)
                logger.warning("Gemini %s on %s (attempt %d); retrying in %.1fs", code, task, attempt + 1, delay)
                await asyncio.sleep(delay)
                continue
            _set_error(f"Gemini API error {code}: {getattr(exc, 'message', None) or exc}")
            logger.warning("Gemini %s failed with API error %s: %s", task, code, exc)
            return None
        except Exception as exc:  # noqa: BLE001
            _set_error(f"{type(exc).__name__}: {exc}")
            logger.warning("Gemini %s failed: %s", task, exc)
            return None
    return None


# --------------------------------------------------------------------------- coercion helpers
def _coerce(value: Any, allowed: list[str], default: str, synonyms: Optional[dict[str, str]] = None) -> str:
    text = str(value or "").strip()
    if not text:
        return default
    lowered = text.lower()
    for a in allowed:
        if a.lower() == lowered:
            return a
    if synonyms:
        for key, target in synonyms.items():
            if key in lowered:
                return target
    for a in allowed:
        if a.lower() in lowered or lowered in a.lower():
            return a
    match = difflib.get_close_matches(lowered, [a.lower() for a in allowed], n=1, cutoff=0.5)
    if match:
        return next(a for a in allowed if a.lower() == match[0])
    return default


_CATEGORY_SYNONYMS = {
    "top": "Tops", "shirt": "Tops", "tee": "Tops", "jacket": "Tops", "hoodie": "Tops", "sweater": "Tops",
    "bottom": "Bottoms", "pant": "Bottoms", "jean": "Bottoms", "trouser": "Bottoms", "short": "Bottoms", "skirt": "Bottoms",
    "shoe": "Footwear", "sneaker": "Footwear", "boot": "Footwear", "sandal": "Footwear", "loafer": "Footwear",
    "accessor": "Accessories", "watch": "Accessories", "belt": "Accessories", "bag": "Accessories", "glasses": "Accessories", "cap": "Accessories",
}
_OCCASION_SYNONYMS = {
    "college": "College / Everyday", "everyday": "College / Everyday", "casual": "College / Everyday",
    "smart": "Smart Casual", "party": "Party / Night Out", "night": "Party / Night Out",
    "formal": "Formal / Presentation", "office": "Formal / Presentation", "presentation": "Formal / Presentation",
    "ethnic": "Ethnic / Festive", "festive": "Ethnic / Festive", "wedding": "Ethnic / Festive",
}
_SEASON_SYNONYMS = {"all": "All-Season", "summer": "Summer", "winter": "Winter", "monsoon": "Monsoon", "rain": "Monsoon", "spring": "Spring/Autumn", "autumn": "Spring/Autumn", "fall": "Spring/Autumn"}
_FORMALITY_SYNONYMS = {"informal": "Casual", "business formal": "Formal", "formal": "Formal", "athlet": "Athleisure", "sport": "Athleisure", "smart": "Smart Casual", "business": "Smart Casual", "festive": "Festive", "ethnic": "Festive", "casual": "Casual"}
_FIT_SYNONYMS = {
    "extra-oversized": "extra-oversized", "extra oversized": "extra-oversized", "baggy": "extra-oversized", "super boxy": "extra-oversized",
    "oversized": "oversized", "relaxed": "oversized", "loose": "oversized", "boxy": "oversized", "wide": "oversized", "drop": "oversized",
    "fitted": "fitted", "slim": "fitted", "skinny": "fitted", "tailored": "fitted", "bodycon": "fitted", "tight": "fitted",
    "regular": "regular", "mid-size": "regular", "midsize": "regular", "classic": "regular", "standard": "regular",
}


def _hex_or(value: str, fallback_name: str) -> str:
    m = re.search(r"#?([0-9A-Fa-f]{6})\b", value or "")
    if m:
        return f"#{m.group(1).upper()}"
    short = re.fullmatch(r"#?([0-9A-Fa-f]{3})", (value or "").strip())
    if short:
        return "#" + "".join(c * 2 for c in short.group(1)).upper()
    named = similarity._resolve_color(fallback_name)  # noqa: SLF001 - shared color name resolver
    return (named or "#9CA3AF").upper()


def _bbox_from_box2d(box: list[int]) -> Optional[list[float]]:
    if not box or len(box) != 4:
        return None
    try:
        ymin, xmin, ymax, xmax = (max(0.0, min(1000.0, float(v))) / 1000.0 for v in box)
    except (TypeError, ValueError):
        return None
    if xmax <= xmin or ymax <= ymin:
        return None
    return [round(xmin, 4), round(ymin, 4), round(xmax - xmin, 4), round(ymax - ymin, 4)]


def _to_detected(s: ScanItemSchema, with_bbox: bool = True) -> DetectedItem:
    category = _coerce(s.category, CATEGORIES, "Tops", _CATEGORY_SYNONYMS)
    color = (s.color or "").strip() or similarity.nearest_color_name(_hex_or(s.color_hex, ""))
    color_hex = _hex_or(s.color_hex, color)
    return DetectedItem(
        temp_id=f"tmp-{uuid.uuid4().hex[:8]}",
        name=(s.name or f"{color} {s.type}").strip()[:120],
        category=category,  # type: ignore[arg-type]
        type=(s.type or "Item").strip()[:40],
        color=color[:40],
        color_hex=color_hex,
        formality=_coerce(s.formality, FORMALITIES, "Casual", _FORMALITY_SYNONYMS),  # type: ignore[arg-type]
        season=_coerce(s.season, SEASONS, "All-Season", _SEASON_SYNONYMS),  # type: ignore[arg-type]
        occasion=_coerce(s.occasion, OCCASIONS, "College / Everyday", _OCCASION_SYNONYMS),  # type: ignore[arg-type]
        warmth=max(0, min(5, int(s.warmth))),
        fit=_coerce(getattr(s, "fit", "regular"), FITS, "regular", _FIT_SYNONYMS),  # type: ignore[arg-type]
        confidence=max(0.0, min(1.0, float(s.confidence))),
        bbox=_bbox_from_box2d(s.box_2d) if with_bbox else None,
    )


def _items_digest(items: list[WardrobeItem]) -> str:
    raw = "|".join(f"{i.id}:{i.name}:{i.color_hex}:{i.status}:{i.formality}:{i.warmth}:{i.fit}:{i.gender}" for i in sorted(items, key=lambda x: x.id))
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _closet_lines(items: list[WardrobeItem]) -> str:
    return "\n".join(
        f"- id={i.id} | {i.name} | {i.category}/{i.type} | color={i.color} {i.color_hex} | fit={i.fit} | gender={i.gender} | formality={i.formality} | warmth={i.warmth} | best for={i.occasion} | season={i.season}"
        for i in items
    )


def _live_weather(w: Optional[Weather]) -> Optional[Weather]:
    if w is None or not w.is_live or w.temp_c is None:
        return None
    return w


def _weather_line(w: Optional[Weather]) -> str:
    w = _live_weather(w)
    if w is None or w.temp_c is None:
        return "Weather: unknown (do not assume any)."
    feels = w.feels_like_c if w.feels_like_c is not None else w.temp_c
    return f"Weather in {w.city}: {w.temp_c:.0f}C (feels {feels:.0f}C), {w.description}, {'raining' if w.is_rainy else 'dry'}."


def _body_line(body_shape: Optional[str], height_cm: Optional[float], waist_in: Optional[float], fit: Optional[str]) -> str:
    bits: list[str] = []
    if body_shape:
        bits.append(f"body shape={body_shape}")
    if height_cm is not None:
        bits.append(f"height={height_cm:.0f} cm")
    if waist_in is not None:
        bits.append(f"waist={waist_in:.0f} in ({waist_in * 2.54:.0f} cm)")
    if fit:
        bits.append(f"preferred garment fit={fit}")
    return ("User measurements & fit: " + ", ".join(bits) + ".") if bits else ""
def _one_sentence(text: str, fallback: str) -> str:
    cleaned = " ".join((text or "").split())
    if not cleaned:
        return fallback
    parts = re.split(r"(?<=[.!?])\s+", cleaned)
    first = parts[0].strip()
    if len(first) < 12:
        return fallback
    return first if first[-1] in ".!?" else first + "."


_SCAN_PROMPT = """You are the vision engine of a digital wardrobe app. Look at the photo and catalogue clothing for the user's closet.

STRICT RULES
- Detect ONLY the foreground clothing and accessories that are worn by the main, centered person, or the centered product itself.
- IGNORE the background and anything not worn: beds, sofas, furniture, bags lying around, walls, other people, hangers, mannequin stands/bases, shop displays, price tags, and reflections.
- One entry per distinct garment (e.g. coat, blazer, shirt, t-shirt, trousers, jeans, skirt, shoes, tie, watch, belt, sunglasses, bag). Do not list the same garment twice. Skip tiny or unclear items.
- box_2d is [ymin, xmin, ymax, xmax] scaled 0-1000 and must tightly surround that single garment.
- color_hex must be the garment's own dominant color (not lighting, skin, or background) as #RRGGBB.
- name: short and product-like, e.g. 'Black Tailored Coat', 'Black Silk Tie', 'Navy Slim-Fit Blazer'.
- category must be exactly one of: Tops, Bottoms, Footwear, Accessories.
- Use Tops for coats, jackets, blazers, shirts, tees, kurtis, kurtas, blouses; Accessories for ties, belts, watches, bags, sunglasses, jewelry, dupattas.
- formality: Casual, Smart Casual, Formal, Athleisure or Festive. season: All-Season, Summer, Winter, Monsoon or Spring/Autumn.
- occasion: College / Everyday, Smart Casual, Party / Night Out, Formal / Presentation or Ethnic / Festive.
- warmth: 0 (tie, sunglasses, shorts) to 5 (heavy winter coat). confidence: your certainty 0-1.
- fit: silhouette/drape — must be exactly one of: fitted (body-skimming, slim, tailored), regular (standard mid-size ease), oversized (relaxed boxy cut, dropped shoulders, wide leg), extra-oversized (baggy streetwear drape, pronounced drop-shoulder).
"""


async def scan_clothing(img: Image.Image, mode: str, filename_hint: str = "") -> ScanResult:
    try:
        if is_configured():
            mode_rule = {
                "single": "MODE: single item. Return EXACTLY ONE item: the main garment or accessory that dominates the frame.",
                "outfit": "MODE: full outfit. Return every visible worn garment/accessory of the main person (typically 2-6 items).",
            }.get(mode, "MODE: auto. If the photo shows a person wearing an outfit return each worn item; if it shows one product return exactly one item.")
            data = _img_bytes(img)
            hint = f"Filename hint (may help): {filename_hint}" if filename_hint else ""
            parsed = await _generate(
                "scan",
                [types.Part.from_bytes(data=data, mime_type="image/jpeg"), f"{_SCAN_PROMPT}\n{mode_rule}\n{hint}"],
                ScanSchema,
                [hashlib.sha256(data).hexdigest(), mode, filename_hint],
            )
            if parsed is not None and parsed.items:
                detected = [_to_detected(s) for s in parsed.items[:8]]
                if mode == "single":
                    detected = [max(detected, key=lambda d: d.confidence)]
                    resolved = "single"
                elif mode == "outfit":
                    resolved = "outfit"
                else:
                    resolved = "outfit" if len(detected) > 1 else "single"
                return ScanResult(mode=resolved, items=detected, image_url=None, source="gemini", notes=_one_sentence(parsed.notes, "Detected with Gemini vision."))  # type: ignore[arg-type]
    except Exception as exc:  # noqa: BLE001
        _set_error(f"{type(exc).__name__}: {exc}")
        logger.warning("scan_clothing failed, using heuristic fallback: %s", exc)
    return stylist.heuristic_detect(img, mode, filename_hint)


# --------------------------------------------------------------------------- outfits
def _rating_from_schema(r: RatingSchema, selected: list[WardrobeItem], fallback: OutfitRating) -> OutfitRating:
    clamp = lambda v: round(max(0.0, min(10.0, float(v))), 1)  # noqa: E731
    harmony = stylist.harmony_for(selected)
    scheme = (r.harmony_scheme or "").strip() or harmony.scheme
    return OutfitRating(
        score=round(max(5.5, min(9.8, float(r.score))), 1),
        harmony=ColorHarmony(
            scheme=scheme,
            score=clamp(r.harmony_score),
            palette=[PaletteColor(name=p.name, hex=p.hex) for p in harmony.palette],
            notes=(r.harmony_notes or "").strip() or harmony.notes,
        ),
        breakdown=[
            RatingBreakdown(label="Color Harmony", score=clamp(r.harmony_score)),
            RatingBreakdown(label="Occasion Fit", score=clamp(r.occasion_fit)),
            RatingBreakdown(label="Weather Fit", score=clamp(r.weather_fit)),
            RatingBreakdown(label="Silhouette Balance", score=clamp(r.silhouette_balance)),
        ],
        advice=_one_sentence(r.advice, fallback.advice),
    )


async def generate_outfit(items: list[WardrobeItem], req: RecommendRequest, weather: Optional[Weather]) -> Outfit:
    weather = _live_weather(weather)
    fallback = stylist.recommend_outfit(items, req, weather)
    try:
        clean = stylist._clean(items, req.gender)  # noqa: SLF001
        if not is_configured() or len(clean) < 3:
            return fallback
        by_id = {i.id: i for i in clean}
        gender_line = f"Active style mode: {req.gender} (choose only pieces fitting this wardrobe)." if req.gender else ""
        body_line = _body_line(req.body_shape, req.height_cm, req.waist_in, req.fit)
        prompt = f"""You are an elite personal stylist. Build ONE outfit from the user's CLEAN closet only.

Occasion: {req.occasion}
Mood: {req.mood}
{gender_line}
{body_line}
{_weather_line(weather) if req.adapt_weather else 'Weather: ignore.'}
Variation seed: {req.variant} (a higher number means choose a different but still great combination than the obvious one).

Closet (use ONLY these ids):
{_closet_lines(clean)}

Rules
- Choose exactly one top (a Tops item that is not a jacket/coat/hoodie layer unless nothing else exists), one bottom, one footwear, 1-3 accessories.
- outerwear_id: a Tops item of type Coat/Jacket/Blazer/Hoodie/Overshirt/Sweater/Sweatshirt only when weather or occasion calls for a layer (>=26C: never warmth>=3 heavy coats/layers; <=16C: add a warm layer), else an empty string.
- Rain: prefer boots/dark footwear and darker bottoms; avoid suede shoes or pale white/ivory bottoms. Strictly honor occasion tags: for Ethnic / Festive ALWAYS choose traditional/ethnic pieces (Kurti, Kurta, Palazzo, Dupatta, Juttis) over western shirts/tees when available; only fall back to formal pieces if no festive pieces exist.
- Respect the mood: Minimal & Clean = neutrals/low contrast; Streetwear = tees/hoodies/sneakers; Bold = one saturated accent; Cozy = warm layers; Sharp = formal pieces, tie, and a watch.
- rationale: explain why the items fit the weather, occasion, and the user's body proportions.
- rating: honest scores 0-10 (overall realistic range 6.5-9.6). advice must be exactly ONE actionable proportion/styling sentence tailored to their body measurements and unused closet pieces when possible.
"""
        parsed = await _generate(
            "outfit",
            [prompt],
            OutfitSchema,
            [_items_digest(clean), req.occasion, req.mood, req.variant, req.adapt_weather, req.gender,
             req.body_shape, req.height_cm, req.waist_in, req.fit,
             None if weather is None or not req.adapt_weather else (round(weather.temp_c), weather.is_rainy)],
        )
        if parsed is None:
            return fallback

        def pick(item_id: str, cat: str, outer: bool) -> Optional[WardrobeItem]:
            it = by_id.get((item_id or "").strip())
            if it is None or it.category != cat:
                return None
            if cat == "Tops" and stylist._is_outer(it) != outer:  # noqa: SLF001
                return None
            return it

        top = pick(parsed.top_id, "Tops", False)
        outer = pick(parsed.outerwear_id, "Tops", True) if parsed.outerwear_id.strip() else None
        bottom = pick(parsed.bottom_id, "Bottoms", False)
        shoe = pick(parsed.footwear_id, "Footwear", False)
        accs: list[WardrobeItem] = []
        for aid in parsed.accessory_ids:
            it = by_id.get((aid or "").strip())
            if it is not None and it.category == "Accessories" and it not in accs:
                accs.append(it)
        accs = accs[:3]
        t = (
            None
            if weather is None or not req.adapt_weather or weather.temp_c is None
            else (weather.temp_c + (weather.feels_like_c if weather.feels_like_c is not None else weather.temp_c)) / 2
        )
        if outer is not None and t is not None and t >= 26 and outer.warmth >= 3:
            outer = None

        complete = top is not None and bottom is not None and shoe is not None and bool(accs)
        top = top or fallback.top
        bottom = bottom or fallback.bottom
        shoe = shoe or fallback.footwear
        accs = accs or fallback.accessories
        if outer is None and t is not None and t <= 16 and fallback.outerwear is not None:
            outer = fallback.outerwear
            complete = False
        selected = [p for p in (top, outer, bottom, shoe, *accs) if p is not None]
        rules_rating = stylist.score_outfit(selected, req.occasion, weather if req.adapt_weather else None, clean)
        rating = _rating_from_schema(parsed.rating, selected, rules_rating) if complete else rules_rating
        oid = "out-" + hashlib.sha1(("|".join(p.id for p in selected) + f"|{req.occasion}|{req.mood}|{req.variant}|g").encode()).hexdigest()[:10]
        return Outfit(
            id=oid,
            title=(parsed.title or "").strip()[:60] or fallback.title,
            occasion=req.occasion,
            mood=req.mood,
            top=top,
            outerwear=outer,
            bottom=bottom,
            footwear=shoe,
            accessories=accs,
            rationale=" ".join((parsed.rationale or "").split()) or fallback.rationale,
            rating=rating,
            weather=weather,
            source="gemini",
        )
    except Exception as exc:  # noqa: BLE001
        _set_error(f"{type(exc).__name__}: {exc}")
        logger.warning("generate_outfit failed, using rules: %s", exc)
        return fallback


async def rate_outfit(
    selected: list[WardrobeItem],
    occasion: Optional[str],
    weather: Optional[Weather],
    all_items: Optional[list[WardrobeItem]] = None,
    body_shape: Optional[str] = None,
    height_cm: Optional[float] = None,
    waist_in: Optional[float] = None,
    fit: Optional[str] = None,
) -> OutfitRating:
    weather = _live_weather(weather)
    fallback = stylist.score_outfit(selected, occasion, weather, all_items)
    try:
        if not is_configured() or not selected:
            return fallback
        others = [i for i in (all_items or []) if i.status == "Clean" and i.id not in {s.id for s in selected}]
        body_line = _body_line(body_shape, height_cm, waist_in, fit)
        prompt = f"""You are a candid, expert personal stylist. Rate this outfit and give tailored proportion & styling advice.

Occasion: {occasion or 'unspecified'}
{body_line}
{_weather_line(weather)}

Outfit:
{_closet_lines(selected)}

Other clean pieces the user owns (use these names in the advice when helpful):
{_closet_lines(others) if others else '(none)'}

Return honest 0-10 scores (overall realistic range 6.5-9.6 for decent outfits; lower for clashes such as a hoodie at a formal event).
Color harmony: name the scheme (Neutral Monochrome, Tonal Neutrals + Accent, Complementary, Analogous or High Contrast).
advice: EXACTLY ONE actionable proportion and styling sentence tailored to the user's body shape, measurements, fit, and outfit pieces (naming specific unused closet pieces when helpful).
"""
        parsed = await _generate(
            "rate",
            [prompt],
            RatingSchema,
            [_items_digest(selected), _items_digest(others), occasion, body_shape, height_cm, waist_in, fit,
             None if weather is None else (round(weather.temp_c), weather.is_rainy)],
        )
        if parsed is None:
            return fallback
        return _rating_from_schema(parsed, selected, fallback)
    except Exception as exc:  # noqa: BLE001
        _set_error(f"{type(exc).__name__}: {exc}")
        logger.warning("rate_outfit failed, using rules: %s", exc)
        return fallback


# --------------------------------------------------------------------------- trips
async def plan_trip(items: list[WardrobeItem], req: TripRequest, weather: Optional[Weather]) -> PackingPlan:
    weather = _live_weather(weather)
    fallback = stylist.plan_trip(items, req, weather)
    try:
        clean = [i for i in items if i.status == "Clean"]
        if not is_configured() or len(clean) < 5:
            return fallback
        by_id = {i.id: i for i in clean}
        n_outfits = max(3, req.days)
        prompt = f"""You are a travel stylist. Build a minimal packing capsule from the user's CLEAN closet.

Trip: {req.description}
Days: {req.days}
{_weather_line(weather)}

Closet (use ONLY these ids):
{_closet_lines(clean)}

Rules
- item_ids: a capsule of 5-8 pieces with at least 2 tops, 1-2 bottoms, 1-2 footwear and 1-2 accessories. Add a layer if it is cold or rainy; avoid heavy layers when it is hot.
- outfits: exactly {n_outfits} outfits (day 1..{n_outfits}), each built ONLY from capsule ids (one top, optional layer, one bottom, one footwear, 0-2 accessories). Vary the combinations and match formality to the event; day labels like 'Travel day' or 'Main event'.
- tips: 3-4 short practical tips, weather-aware. If the event is festive and the closet has no festive pieces, say so honestly.
- title: short; summary: one sentence.
"""
        parsed = await _generate(
            "trip", [prompt], TripSchema,
            [_items_digest(clean), req.description, req.days, None if weather is None else (round(weather.temp_c), weather.is_rainy)],
        )
        if parsed is None:
            return fallback
        capsule: list[WardrobeItem] = []
        for iid in parsed.item_ids:
            it = by_id.get((iid or "").strip())
            if it is not None and it not in capsule:
                capsule.append(it)
        tops = [i for i in capsule if i.category == "Tops"]
        if not (5 <= len(capsule) <= 9) or len(tops) < 2 or not any(i.category == "Bottoms" for i in capsule) or not any(i.category == "Footwear" for i in capsule):
            return fallback
        ids = {i.id for i in capsule}
        outfits: list[PackingOutfit] = []
        for o in parsed.outfits[:n_outfits]:
            oi = [x for x in dict.fromkeys(o.item_ids) if x in ids]
            if len(oi) >= 3:
                outfits.append(PackingOutfit(day=len(outfits) + 1, label=(o.label or f"Day {len(outfits) + 1}").strip()[:40], item_ids=oi, note=" ".join((o.note or "").split())))
        if len(outfits) < max(3, min(n_outfits, 3)):
            return fallback
        tips = [" ".join(t.split()) for t in parsed.tips if t and t.strip()][:4]
        if len(tips) < 3:
            tips = (tips + fallback.tips)[:4]
        return PackingPlan(
            title=(parsed.title or "").strip()[:80] or fallback.title,
            summary=" ".join((parsed.summary or "").split()) or fallback.summary,
            items=capsule,
            outfits=outfits,
            weather=weather,
            tips=tips,
            source="gemini",
        )
    except Exception as exc:  # noqa: BLE001
        _set_error(f"{type(exc).__name__}: {exc}")
        logger.warning("plan_trip failed, using rules: %s", exc)
        return fallback


# --------------------------------------------------------------------------- shopping
async def analyze_purchase(img: Image.Image, items: list[WardrobeItem], filename_hint: str = "") -> ShoppingAnalysis:
    def rules_fallback() -> ShoppingAnalysis:
        scan = stylist.heuristic_detect(img, "single", filename_hint)
        return stylist.analyze_purchase(scan.items[0], items)

    try:
        if not is_configured():
            return rules_fallback()
        data = _img_bytes(img)
        owned = items
        prompt = f"""You are a shopping advisor for a digital wardrobe. The photo shows ONE product the user is considering buying (ignore any background, models' other clothes, hangers or props).

1. Identify the product as `item` (box_2d [ymin,xmin,ymax,xmax] 0-1000). category must be one of Tops, Bottoms, Footwear, Accessories.
2. duplicate_ids: ids of closet items that are near-duplicates (same category, type and a very similar color). duplicate_message: one sentence, e.g. 'You already own 2 black crew-neck tees.' or that nothing similar exists.
3. pairs: 3-4 closet items (ids) that pair best with the product (best bottoms/footwear/accessories if it is a top; best tops/footwear if it is a bottom), each with a one-line reason.
4. compatibility_score 0-100 for how many existing outfits it unlocks, plus a one-sentence compatibility_summary.
5. verdict: Buy, Consider or Skip (Skip when it duplicates what they own or pairs with little), verdict_reason one sentence.

Filename hint: {filename_hint or 'none'}

User's closet (use ONLY these ids):
{_closet_lines(owned)}
"""
        parsed = await _generate(
            "purchase",
            [types.Part.from_bytes(data=data, mime_type="image/jpeg"), prompt],
            PurchaseSchema,
            [hashlib.sha256(data).hexdigest(), _items_digest(owned), filename_hint],
        )
        if parsed is None:
            return rules_fallback()
        by_id = {i.id: i for i in owned}
        detected = _to_detected(parsed.item)
        rules = stylist.analyze_purchase(detected, items)
        dupes = [by_id[d] for d in dict.fromkeys(parsed.duplicate_ids) if d in by_id and by_id[d].category == detected.category]
        pairs = [
            ShoppingPair(item=by_id[p.item_id], reason=" ".join((p.reason or "").split()) or "Works well with the product.")
            for p in parsed.pairs
            if p.item_id in by_id and by_id[p.item_id].category != detected.category
        ][:4]
        if not pairs:
            pairs = rules.compatibility.pairs
        verdict = _coerce(parsed.verdict, ["Buy", "Consider", "Skip"], rules.verdict)
        return ShoppingAnalysis(
            detected=detected,
            duplicate_alert=DuplicateAlert(
                is_duplicate=bool(dupes),
                message=" ".join((parsed.duplicate_message or "").split()) or rules.duplicate_alert.message,
                similar_items=dupes,
            ),
            compatibility=Compatibility(
                score=max(0, min(100, int(parsed.compatibility_score))),
                pairs=pairs,
                summary=" ".join((parsed.compatibility_summary or "").split()) or rules.compatibility.summary,
            ),
            verdict=verdict,  # type: ignore[arg-type]
            verdict_reason=" ".join((parsed.verdict_reason or "").split()) or rules.verdict_reason,
            image_url=None,
            source="gemini",
        )
    except Exception as exc:  # noqa: BLE001
        _set_error(f"{type(exc).__name__}: {exc}")
        logger.warning("analyze_purchase failed, using rules: %s", exc)
        return rules_fallback()
