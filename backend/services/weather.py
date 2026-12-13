"""Weather lookup: OpenWeatherMap (if keyed) -> keyless Open-Meteo -> deterministic mock.

`get_weather` never raises; results are cached in memory for 10 minutes per city.
"""
from __future__ import annotations

import hashlib
import logging
import time
from typing import Optional

import httpx

import config
from models import Weather

log = logging.getLogger("wardrobe.weather")

CACHE_TTL_S = 600
HTTP_TIMEOUT_S = 5.0
_cache: dict[str, tuple[float, Weather]] = {}

# WMO weather code -> (condition label, icon)
_WMO: dict[int, tuple[str, str]] = {
    0: ("Clear", "clear"), 1: ("Mostly Clear", "clear"), 2: ("Partly Cloudy", "clouds"),
    3: ("Overcast", "clouds"), 45: ("Fog", "mist"), 48: ("Fog", "mist"),
    51: ("Light Drizzle", "drizzle"), 53: ("Drizzle", "drizzle"), 55: ("Heavy Drizzle", "drizzle"),
    56: ("Freezing Drizzle", "drizzle"), 57: ("Freezing Drizzle", "drizzle"),
    61: ("Light Rain", "rain"), 63: ("Rain", "rain"), 65: ("Heavy Rain", "rain"),
    66: ("Freezing Rain", "rain"), 67: ("Freezing Rain", "rain"),
    71: ("Light Snow", "snow"), 73: ("Snow", "snow"), 75: ("Heavy Snow", "snow"), 77: ("Snow Grains", "snow"),
    80: ("Rain Showers", "rain"), 81: ("Rain Showers", "rain"), 82: ("Heavy Showers", "rain"),
    85: ("Snow Showers", "snow"), 86: ("Snow Showers", "snow"),
    95: ("Thunderstorm", "storm"), 96: ("Thunderstorm", "storm"), 99: ("Thunderstorm", "storm"),
}

# OpenWeatherMap `weather[0].main` -> icon
_OWM_ICONS = {
    "clear": "clear", "clouds": "clouds", "rain": "rain", "drizzle": "drizzle",
    "thunderstorm": "storm", "snow": "snow",
}


def _icon_from_owm(main: str) -> str:
    return _OWM_ICONS.get(main.strip().lower(), "mist")  # Mist/Haze/Fog/Smoke/Dust -> mist


def _make(city: str, country: Optional[str], temp: float, feels: float, condition: str,
          description: str, humidity: float, wind_kph: float, icon: str, source: str,
          precipitation: float = 0.0) -> Weather:
    return Weather(
        city=city,
        country=country,
        temp_c=round(temp, 1),
        feels_like_c=round(feels, 1),
        condition=condition,
        description=description,
        humidity=int(round(humidity)),
        wind_kph=round(wind_kph, 1),
        is_rainy=icon in ("rain", "drizzle", "storm") or precipitation > 0.2,
        icon=icon,  # type: ignore[arg-type]
        source=source,  # type: ignore[arg-type]
    )


async def _openweathermap(client: httpx.AsyncClient, city: str) -> Weather:
    r = await client.get(
        "https://api.openweathermap.org/data/2.5/weather",
        params={"q": city, "units": "metric", "appid": config.OPENWEATHER_API_KEY},
    )
    r.raise_for_status()
    d = r.json()
    w = (d.get("weather") or [{}])[0]
    main = w.get("main", "Clear")
    m = d.get("main", {})
    precip = (d.get("rain") or {}).get("1h", 0.0)
    return _make(
        d.get("name") or city, (d.get("sys") or {}).get("country"),
        m.get("temp", 25), m.get("feels_like", m.get("temp", 25)),
        main.title(), str(w.get("description", main)).capitalize(),
        m.get("humidity", 50), (d.get("wind") or {}).get("speed", 0) * 3.6,
        _icon_from_owm(main), "openweathermap", precip,
    )


async def _open_meteo(client: httpx.AsyncClient, city: str) -> Weather:
    geo = await client.get(
        "https://geocoding-api.open-meteo.com/v1/search",
        params={"name": city, "count": 1, "language": "en", "format": "json"},
    )
    geo.raise_for_status()
    results = geo.json().get("results") or []
    if not results:
        raise LookupError(f"city not found: {city}")
    place = results[0]
    r = await client.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": place["latitude"],
            "longitude": place["longitude"],
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation",
            "timezone": "auto",
        },
    )
    r.raise_for_status()
    cur = r.json()["current"]
    code = int(cur.get("weather_code", 0))
    condition, icon = _WMO.get(code, ("Clear", "clear"))
    return _make(
        place.get("name") or city, place.get("country_code"),
        cur["temperature_2m"], cur.get("apparent_temperature", cur["temperature_2m"]),
        condition, condition, cur.get("relative_humidity_2m", 50), cur.get("wind_speed_10m", 0),
        icon, "open-meteo", cur.get("precipitation", 0.0) or 0.0,
    )


def mock_weather(city: str) -> Weather:
    """Deterministic, plausible weather derived from a hash of the city name."""
    h = int(hashlib.sha256(city.strip().lower().encode()).hexdigest(), 16)
    temp = 18 + (h % 15)  # 18..32 C
    condition, icon = [("Clear", "clear"), ("Partly Cloudy", "clouds"), ("Clear", "clear"),
                       ("Overcast", "clouds"), ("Light Rain", "rain")][(h >> 8) % 5]
    return _make(
        city.strip().title() or config.DEFAULT_CITY, None, temp, temp + ((h >> 12) % 4) - 1,
        condition, f"{condition} (estimated)", 35 + (h >> 16) % 50, 4 + (h >> 20) % 16, icon, "mock",
    )


async def get_weather(city: str) -> Weather:
    """Best available weather for `city`. Never raises."""
    name = (city or "").strip() or config.DEFAULT_CITY
    key = name.lower()
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < CACHE_TTL_S:
        return hit[1]

    weather: Optional[Weather] = None
    providers = ([_openweathermap] if config.weather_configured() else []) + [_open_meteo]
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S) as client:
            for provider in providers:
                try:
                    weather = await provider(client, name)
                    break
                except Exception as exc:  # network, HTTP status, parsing, unknown city
                    log.info("weather provider %s failed for %r: %s", provider.__name__, name, exc)
    except Exception as exc:
        log.info("weather client error: %s", exc)

    if weather is None:
        weather = mock_weather(name)
        _cache[key] = (time.monotonic() - CACHE_TTL_S + 60, weather)  # retry live data after a minute
    else:
        _cache[key] = (time.monotonic(), weather)
    return weather
