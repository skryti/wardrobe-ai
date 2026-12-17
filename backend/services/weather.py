"""Live weather lookup: OpenWeatherMap (if keyed) -> keyless Open-Meteo -> honest unavailable state.

Never returns fake temperatures on failure; logs actual HTTP status/errors and returns `is_live=False`.
"""
from __future__ import annotations

import logging
from typing import Optional

import httpx

import config
from models import Weather

log = logging.getLogger("wardrobe.weather")

HTTP_TIMEOUT_S = 8.0
_HEADERS = {"User-Agent": "WardrobeAI/1.0"}

# Fallback coordinates used only if Open-Meteo geocoding is rate-limited on a shared cloud IP.
_FALLBACK_COORDS: dict[str, tuple[float, float, str, str]] = {
    "gwalior": (26.22983, 78.17337, "Gwalior", "IN"),
    "delhi": (28.65195, 77.23149, "Delhi", "IN"),
    "new delhi": (28.61390, 77.20900, "New Delhi", "IN"),
    "mumbai": (19.07283, 72.88261, "Mumbai", "IN"),
    "bengaluru": (12.97194, 77.59369, "Bengaluru", "IN"),
    "bangalore": (12.97194, 77.59369, "Bengaluru", "IN"),
    "london": (51.50853, -0.12574, "London", "GB"),
    "new york": (40.71427, -74.00597, "New York", "US"),
}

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
    return _OWM_ICONS.get(main.strip().lower(), "mist")


def _make(
    city: str,
    country: Optional[str],
    temp: float,
    feels: float,
    condition: str,
    description: str,
    humidity: float,
    wind_kph: float,
    icon: str,
    source: str,
    precipitation: float = 0.0,
    is_day: Optional[bool] = None,
) -> Weather:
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
        is_live=True,
        is_day=is_day,
        icon=icon,  # type: ignore[arg-type]
        source=source,  # type: ignore[arg-type]
        error=None,
    )


def unavailable_weather(city: str, error: Optional[str] = None) -> Weather:
    """Honest unavailable state returned when all live providers fail (never invents fake °C)."""
    return Weather(
        city=city.strip().title() or config.DEFAULT_CITY,
        country=None,
        temp_c=None,
        feels_like_c=None,
        condition="Unavailable",
        description="Live weather unavailable",
        humidity=None,
        wind_kph=None,
        is_rainy=False,
        is_live=False,
        is_day=None,
        icon="mist",
        source="unavailable",
        error=error,
    )


# Backwards-compatible symbol alias (no longer generates fake 18..32°C temperatures).
mock_weather = unavailable_weather


async def _openweathermap(client: httpx.AsyncClient, city: str) -> Weather:
    r = await client.get(
        "https://api.openweathermap.org/data/2.5/weather",
        params={"q": city, "units": "metric", "appid": config.OPENWEATHER_API_KEY},
    )
    r.raise_for_status()
    d = r.json()
    w = (d.get("weather") or [{}])[0]
    main = w.get("main", "Clear")
    owm_icon = str(w.get("icon", ""))
    is_day: Optional[bool] = True if owm_icon.endswith("d") else (False if owm_icon.endswith("n") else None)
    m = d.get("main", {})
    if "temp" not in m:
        raise ValueError("OpenWeatherMap response missing main.temp")
    temp = float(m["temp"])
    feels = float(m.get("feels_like", temp))
    precip = float((d.get("rain") or {}).get("1h", 0.0) or 0.0)
    return _make(
        d.get("name") or city,
        (d.get("sys") or {}).get("country"),
        temp,
        feels,
        main.title(),
        str(w.get("description", main)).capitalize(),
        float(m.get("humidity", 50)),
        float((d.get("wind") or {}).get("speed", 0)) * 3.6,
        _icon_from_owm(main),
        "openweathermap",
        precip,
        is_day=is_day,
    )


async def _geocode_open_meteo(client: httpx.AsyncClient, city: str) -> tuple[float, float, str, Optional[str]]:
    try:
        geo = await client.get(
            "https://geocoding-api.open-meteo.com/v1/search",
            params={"name": city, "count": 1, "language": "en", "format": "json"},
        )
        geo.raise_for_status()
        results = geo.json().get("results") or []
        if results:
            place = results[0]
            return (
                float(place["latitude"]),
                float(place["longitude"]),
                str(place.get("name") or city),
                place.get("country_code"),
            )
    except Exception as exc:
        fallback = _FALLBACK_COORDS.get(city.strip().lower())
        if fallback is not None:
            log.warning("Open-Meteo geocoding failed for %r (%s); using built-in coordinates", city, exc)
            return fallback
        raise
    fallback = _FALLBACK_COORDS.get(city.strip().lower())
    if fallback is not None:
        return fallback
    raise LookupError(f"city not found: {city}")


async def _open_meteo(client: httpx.AsyncClient, city: str) -> Weather:
    lat, lon, resolved_name, country_code = await _geocode_open_meteo(client, city)
    r = await client.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,is_day",
            "timezone": "auto",
            "temperature_unit": "celsius",
        },
    )
    r.raise_for_status()
    cur = r.json()["current"]
    code = int(cur.get("weather_code", 0))
    condition, icon = _WMO.get(code, ("Clear", "clear"))
    raw_is_day = cur.get("is_day")
    is_day: Optional[bool] = bool(raw_is_day) if raw_is_day is not None else None
    temp = float(cur["temperature_2m"])
    feels = float(cur.get("apparent_temperature", temp))
    return _make(
        resolved_name,
        country_code,
        temp,
        feels,
        condition,
        condition,
        float(cur.get("relative_humidity_2m", 50)),
        float(cur.get("wind_speed_10m", 0)),
        icon,
        "open-meteo",
        float(cur.get("precipitation", 0.0) or 0.0),
        is_day=is_day,
    )


async def get_weather(city: str) -> Weather:
    """Fetch live current weather for `city` without stale caching or fake temperatures."""
    name = (city or "").strip() or config.DEFAULT_CITY
    providers = ([_openweathermap] if config.weather_configured() else []) + [_open_meteo]
    errors: list[str] = []

    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT_S, headers=_HEADERS) as client:
            for provider in providers:
                try:
                    return await provider(client, name)
                except httpx.HTTPStatusError as exc:
                    body = " ".join(exc.response.text.split())[:160]
                    msg = f"{provider.__name__}: HTTP {exc.response.status_code} ({body})"
                    errors.append(msg)
                    log.warning("weather lookup failed for %r -> %s", name, msg)
                except Exception as exc:  # network timeout, parsing, unknown city
                    msg = f"{provider.__name__}: {type(exc).__name__}: {exc}"
                    errors.append(msg)
                    log.warning("weather lookup failed for %r -> %s", name, msg)
    except Exception as exc:
        msg = f"client error: {type(exc).__name__}: {exc}"
        errors.append(msg)
        log.warning("weather client error for %r -> %s", name, msg)

    return unavailable_weather(name, error=" | ".join(errors) if errors else "No live weather provider succeeded")
