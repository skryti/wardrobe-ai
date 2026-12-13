"""Central configuration. Secrets are read only from backend/.env (via python-dotenv)."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

API_VERSION = "1.0.0"

DB_PATH = Path(os.getenv("WARDROBE_DB_PATH", str(BASE_DIR / "wardrobe.db")))
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
SEED_PATH = BASE_DIR / "data" / "seed_wardrobe.json"

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
GEMINI_IMAGE_MODEL = os.getenv("GEMINI_IMAGE_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"

OPENWEATHER_API_KEY = os.getenv("OPENWEATHER_API_KEY", "").strip()
DEFAULT_CITY = os.getenv("DEFAULT_CITY", "Gwalior").strip() or "Gwalior"

# Comma-separated list of allowed CORS origins.
CORS_ORIGINS = [
    o.strip().rstrip("/")
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if o.strip()
]
# Allow any local dev port on localhost / 127.0.0.1 / [::1] (e.g., if Vite picks a fallback port).
CORS_ORIGIN_REGEX = (
    os.getenv(
        "CORS_ORIGIN_REGEX",
        r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$",
    ).strip()
    or None
)

MAX_IMAGE_WIDTH = 1024  # every uploaded image is resized to at most this width
MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # reject raw uploads above 15 MB


def gemini_configured() -> bool:
    return bool(GEMINI_API_KEY)


def weather_configured() -> bool:
    return bool(OPENWEATHER_API_KEY)
