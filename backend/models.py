"""Pydantic models for Wardrobe AI.

These mirror frontend/src/types.ts exactly (field names are snake_case on both sides).
API request/response models live here; Gemini structured-output schemas live in
services/gemini_ai.py because they intentionally use simpler, id-based shapes.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Category = Literal["Tops", "Bottoms", "Footwear", "Accessories"]
ItemStatus = Literal["Clean", "In Laundry"]
Season = Literal["All-Season", "Summer", "Winter", "Monsoon", "Spring/Autumn"]
Occasion = Literal[
    "College / Everyday",
    "Smart Casual",
    "Party / Night Out",
    "Formal / Presentation",
    "Ethnic / Festive",
]
Mood = Literal["Minimal & Clean", "Streetwear", "Bold", "Cozy", "Sharp"]
Formality = Literal["Casual", "Smart Casual", "Formal", "Athleisure", "Festive"]
ScanMode = Literal["auto", "single", "outfit"]
WeatherIcon = Literal["clear", "clouds", "rain", "drizzle", "storm", "snow", "mist"]
BodyShape = Literal[
    "petite",
    "slim",
    "athletic",
    "hourglass",
    "broad",
    "rectangle",
    "inverted-triangle",
    "pear",
]
TryOnModelKind = Literal["avatar", "studio", "custom", "photo"]
Gender = Literal["women", "men", "unisex"]
StyleGender = Literal["women", "men"]
Fit = Literal["fitted", "regular", "oversized", "extra-oversized"]

CATEGORIES: list[str] = ["Tops", "Bottoms", "Footwear", "Accessories"]
SEASONS: list[str] = ["All-Season", "Summer", "Winter", "Monsoon", "Spring/Autumn"]
OCCASIONS: list[str] = [
    "College / Everyday",
    "Smart Casual",
    "Party / Night Out",
    "Formal / Presentation",
    "Ethnic / Festive",
]
MOODS: list[str] = ["Minimal & Clean", "Streetwear", "Bold", "Cozy", "Sharp"]
FORMALITIES: list[str] = ["Casual", "Smart Casual", "Formal", "Athleisure", "Festive"]
GENDERS: list[str] = ["women", "men", "unisex"]
FITS: list[str] = ["fitted", "regular", "oversized", "extra-oversized"]

# Tops whose `type` is one of these are an outer layer (the outfit's `outerwear` slot).
OUTERWEAR_TYPES: list[str] = ["Jacket", "Blazer", "Coat", "Hoodie", "Overshirt", "Sweater", "Sweatshirt"]


# --------------------------------------------------------------------------- wardrobe
class WardrobeItemBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category: Category
    type: str = Field("Top", max_length=40)
    color: str = Field("Neutral", max_length=40)
    color_hex: str = Field("#9CA3AF", pattern=r"^#[0-9A-Fa-f]{6}$")
    season: Season = "All-Season"
    occasion: Occasion = "College / Everyday"
    formality: Formality = "Casual"
    warmth: int = Field(1, ge=0, le=5)
    fit: Fit = "regular"
    gender: Gender = "unisex"
    image_url: str = ""


class WardrobeItemCreate(WardrobeItemBase):
    status: ItemStatus = "Clean"
    wear_count: int = Field(0, ge=0)


class WardrobeItemUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    category: Optional[Category] = None
    type: Optional[str] = Field(None, max_length=40)
    color: Optional[str] = Field(None, max_length=40)
    color_hex: Optional[str] = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$")
    season: Optional[Season] = None
    occasion: Optional[Occasion] = None
    formality: Optional[Formality] = None
    warmth: Optional[int] = Field(None, ge=0, le=5)
    fit: Optional[Fit] = None
    gender: Optional[Gender] = None
    status: Optional[ItemStatus] = None
    wear_count: Optional[int] = Field(None, ge=0)
    image_url: Optional[str] = None
    last_worn: Optional[str] = None


class WardrobeItem(WardrobeItemBase):
    id: str
    status: ItemStatus = "Clean"
    wear_count: int = 0
    last_worn: Optional[str] = None
    created_at: str


class BulkCreateRequest(BaseModel):
    items: list[WardrobeItemCreate] = Field(..., min_length=1, max_length=50)


class LogWearRequest(BaseModel):
    item_ids: list[str] = Field(..., min_length=1)


class WardrobeStats(BaseModel):
    total: int
    clean: int
    in_laundry: int
    most_worn: Optional[WardrobeItem] = None
    by_category: dict[str, int]


# --------------------------------------------------------------------------- weather
class Weather(BaseModel):
    city: str
    country: Optional[str] = None
    temp_c: Optional[float] = None
    feels_like_c: Optional[float] = None
    condition: str = "Unavailable"
    description: str = "Live weather unavailable"
    humidity: Optional[int] = None
    wind_kph: Optional[float] = None
    is_rainy: bool = False
    is_live: bool = True
    is_day: Optional[bool] = None
    icon: WeatherIcon = "mist"
    source: Literal["openweathermap", "open-meteo", "unavailable"] = "open-meteo"
    error: Optional[str] = None


# --------------------------------------------------------------------------- scanning
class DetectedItem(BaseModel):
    temp_id: str
    name: str
    category: Category
    type: str
    color: str
    color_hex: str
    formality: Formality
    season: Season
    occasion: Occasion
    warmth: int = Field(1, ge=0, le=5)
    fit: Fit = "regular"
    gender: Gender = "unisex"
    confidence: float = Field(0.8, ge=0, le=1)
    bbox: Optional[list[float]] = None  # normalized [x, y, w, h] in 0..1
    image_url: Optional[str] = None


class ScanResult(BaseModel):
    mode: Literal["single", "outfit"]
    items: list[DetectedItem]
    image_url: Optional[str] = None
    source: Literal["gemini", "fallback"]
    notes: str = ""


# --------------------------------------------------------------------------- outfits
class PaletteColor(BaseModel):
    name: str
    hex: str


class ColorHarmony(BaseModel):
    scheme: str
    score: float = Field(..., ge=0, le=10)
    palette: list[PaletteColor]
    notes: str


class RatingBreakdown(BaseModel):
    label: str
    score: float = Field(..., ge=0, le=10)


class OutfitRating(BaseModel):
    score: float = Field(..., ge=0, le=10)
    harmony: ColorHarmony
    breakdown: list[RatingBreakdown]
    advice: str


class Outfit(BaseModel):
    id: str
    title: str
    occasion: Occasion
    mood: Mood
    top: Optional[WardrobeItem] = None
    outerwear: Optional[WardrobeItem] = None
    bottom: Optional[WardrobeItem] = None
    footwear: Optional[WardrobeItem] = None
    accessories: list[WardrobeItem] = Field(default_factory=list)
    rationale: str
    rating: OutfitRating
    weather: Optional[Weather] = None
    source: Literal["gemini", "rules", "local"]


class RecommendRequest(BaseModel):
    occasion: Occasion = "College / Everyday"
    mood: Mood = "Minimal & Clean"
    adapt_weather: bool = True
    city: str = "Gwalior"
    variant: int = Field(0, ge=0)
    gender: Optional[StyleGender] = None
    body_shape: Optional[BodyShape] = None
    height_cm: Optional[float] = Field(None, ge=150, le=195)
    waist_in: Optional[float] = Field(None, ge=24, le=42)
    fit: Optional[Fit] = None


class ScoreRequest(BaseModel):
    item_ids: list[str] = Field(..., min_length=1)
    occasion: Optional[Occasion] = None
    city: Optional[str] = None
    gender: Optional[StyleGender] = None
    body_shape: Optional[BodyShape] = None
    height_cm: Optional[float] = Field(None, ge=150, le=195)
    waist_in: Optional[float] = Field(None, ge=24, le=42)
    fit: Optional[Fit] = None


# --------------------------------------------------------------------------- try-on
class BodyParams(BaseModel):
    shape: BodyShape = "rectangle"
    height_cm: float = Field(172, ge=150, le=195)
    waist_in: float = Field(32, ge=24, le=42)
    skin_tone: str = "#C68E6A"


class TryOnResult(BaseModel):
    image_url: Optional[str] = None
    method: Literal["gemini", "pollinations", "composite", "local"]
    message: str
    stylist_critique: Optional[str] = None
    debug_reason: Optional[str] = None


# --------------------------------------------------------------------------- planner
class TripRequest(BaseModel):
    description: str = Field(..., min_length=2, max_length=300)
    city: str = Field("Gwalior", max_length=80)
    days: int = Field(3, ge=1, le=10)


class PackingOutfit(BaseModel):
    day: int
    label: str
    item_ids: list[str]
    note: str


class PackingPlan(BaseModel):
    title: str
    summary: str
    items: list[WardrobeItem]
    outfits: list[PackingOutfit]
    weather: Optional[Weather] = None
    tips: list[str]
    source: Literal["gemini", "rules", "local"]


# --------------------------------------------------------------------------- shopping
class DuplicateAlert(BaseModel):
    is_duplicate: bool
    message: str
    similar_items: list[WardrobeItem]


class ShoppingPair(BaseModel):
    item: WardrobeItem
    reason: str


class Compatibility(BaseModel):
    score: int = Field(..., ge=0, le=100)
    pairs: list[ShoppingPair]
    summary: str


class ShoppingAnalysis(BaseModel):
    detected: DetectedItem
    duplicate_alert: DuplicateAlert
    compatibility: Compatibility
    verdict: Literal["Buy", "Consider", "Skip"]
    verdict_reason: str
    image_url: Optional[str] = None
    source: Literal["gemini", "rules", "local"]


# --------------------------------------------------------------------------- system
class EndpointHealth(BaseModel):
    method: str
    path: str
    ok: bool
    latency_ms: Optional[float] = None
    description: str


class McpToolInfo(BaseModel):
    name: str
    signature: str
    description: str


class McpResourceInfo(BaseModel):
    uri: str
    description: str


class McpStatus(BaseModel):
    server: str
    status: Literal["active", "unavailable"]
    transport: str
    tools: list[McpToolInfo]
    resources: list[McpResourceInfo]


class DbStatus(BaseModel):
    path: str
    items: int


class SystemStatus(BaseModel):
    online: bool = True
    api_version: str
    gemini_configured: bool
    weather_configured: bool
    model: str
    endpoints: list[EndpointHealth]
    mcp: McpStatus
    db: DbStatus
