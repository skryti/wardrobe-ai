"""Wardrobe AI API (FastAPI). Swagger UI at /docs, MCP streamable HTTP at /mcp."""
from __future__ import annotations

import inspect
import json
import logging
import os
import tempfile
import time
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

import config
import database as db
from models import (
    BodyParams,
    BulkCreateRequest,
    EndpointHealth,
    LogWearRequest,
    McpResourceInfo,
    McpStatus,
    McpToolInfo,
    Outfit,
    OutfitRating,
    PackingPlan,
    RecommendRequest,
    ScanMode,
    ScanResult,
    ScoreRequest,
    ShoppingAnalysis,
    SystemStatus,
    TripRequest,
    TryOnResult,
    Weather,
    WardrobeItem,
    WardrobeItemCreate,
    WardrobeItemUpdate,
    WardrobeStats,
    DbStatus,
)
from services import gemini_ai, stylist, tryon
from services import image_utils
from services.weather import get_weather
from wardrobe_mcp_server import mcp

log = logging.getLogger("wardrobe.api")

# The MCP app is mounted under /mcp, so its own route is the sub-app root.
mcp.settings.streamable_http_path = "/"
mcp_app = mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    async with mcp.session_manager.run():
        yield


TAGS = [
    {"name": "System", "description": "Health and service status."},
    {"name": "Wardrobe", "description": "Closet CRUD, wear logging and statistics."},
    {"name": "Weather", "description": "Current conditions used by the stylist."},
    {"name": "Scanner", "description": "Detect clothing in photos (Gemini vision with offline fallback)."},
    {"name": "Stylist", "description": "Outfit generation, scoring and virtual try-on."},
    {"name": "Planner", "description": "Trip packing and shopping helper."},
]

app = FastAPI(
    title="Wardrobe AI API",
    version=config.API_VERSION,
    description="Digital closet, AI stylist and privacy-first try-on. Also exposes an MCP server at `/mcp`.",
    openapi_tags=TAGS,
    lifespan=lifespan,
)
_cors_kwargs: dict = {
    "allow_origins": config.CORS_ORIGINS,
    "allow_origin_regex": config.CORS_ORIGIN_REGEX,
    "allow_credentials": False,
    "allow_methods": ["*"],
    "allow_headers": ["*"],
    "expose_headers": ["Mcp-Session-Id"],
}
if "allow_private_network" in inspect.signature(CORSMiddleware.__init__).parameters:
    _cors_kwargs["allow_private_network"] = True

app.add_middleware(CORSMiddleware, **_cors_kwargs)
app.mount("/uploads", StaticFiles(directory=str(config.UPLOAD_DIR)), name="uploads")


# --------------------------------------------------------------------------- helpers
async def _read_image(file: UploadFile):
    """Read an upload with a size guard and return a normalised PIL image (400 on bad input)."""
    raw = await file.read(config.MAX_UPLOAD_BYTES + 1)
    try:
        return image_utils.load_upload(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


def _tool_signature(name: str, schema: dict) -> str:
    return f"{name}({', '.join((schema or {}).get('properties', {}).keys())})"


async def _mcp_status() -> McpStatus:
    try:
        tools = await mcp.list_tools()
        resources = await mcp.list_resources()
        return McpStatus(
            server=mcp.name,
            status="active",
            transport="stdio + streamable-http (/mcp)",
            tools=[
                McpToolInfo(
                    name=t.name,
                    signature=_tool_signature(t.name, t.inputSchema),
                    description=(t.description or "").strip().split("\n\n")[0].replace("\n", " "),
                )
                for t in tools
            ],
            resources=[
                McpResourceInfo(uri=str(r.uri), description=(r.description or "").strip().split("\n\n")[0])
                for r in resources
            ],
        )
    except Exception as exc:
        log.warning("MCP introspection failed: %s", exc)
        return McpStatus(server=mcp.name, status="unavailable", transport="stdio", tools=[], resources=[])


def _timed(method: str, path: str, description: str, check) -> EndpointHealth:
    """Run a cheap internal check and report ok + latency."""
    start = time.perf_counter()
    try:
        ok = bool(check())
    except Exception:
        ok = False
    return EndpointHealth(
        method=method, path=path, ok=ok,
        latency_ms=round((time.perf_counter() - start) * 1000, 2), description=description,
    )


def _upload_dir_writable() -> bool:
    fd, name = tempfile.mkstemp(dir=config.UPLOAD_DIR, prefix=".health-")
    os.close(fd)
    os.unlink(name)
    return True


# --------------------------------------------------------------------------- root + system
@app.get("/", include_in_schema=False)
async def root() -> dict:
    return {"name": "Wardrobe AI API", "version": config.API_VERSION, "docs": "/docs", "health": "/api/health", "mcp": "/mcp/"}


@app.get("/api/health", response_model=SystemStatus, tags=["System"], summary="System status and endpoint health")
async def health() -> SystemStatus:
    """Cheap per-endpoint checks with latency, MCP tools/resources and configuration flags."""
    endpoints = [
        _timed("GET", "/api/wardrobe", "Wardrobe database read", db.count_items),
        _timed("POST", "/api/scan", "Clothing scanner (uploads writable)", _upload_dir_writable),
        _timed("POST", "/api/recommend", "AI outfit generator (closet has items)", lambda: db.count_items() > 0),
        _timed("POST", "/api/score", "Outfit rating", lambda: callable(gemini_ai.rate_outfit)),
        _timed("POST", "/api/tryon", "Virtual try-on (uploads writable)", _upload_dir_writable),
        _timed("GET", "/api/weather", "Weather lookup", lambda: callable(get_weather)),
        _timed("POST", "/api/plan/trip", "Trip packing planner", lambda: callable(stylist.plan_trip)),
        _timed("POST", "/api/shop/analyze", "Shopping analyzer", _upload_dir_writable),
    ]
    return SystemStatus(
        online=True,
        api_version=config.API_VERSION,
        gemini_configured=config.gemini_configured(),
        weather_configured=config.weather_configured(),
        model=config.GEMINI_MODEL,
        endpoints=endpoints,
        mcp=await _mcp_status(),
        db=DbStatus(path=str(config.DB_PATH), items=db.count_items()),
    )


# --------------------------------------------------------------------------- wardrobe
@app.get("/api/wardrobe", response_model=list[WardrobeItem], tags=["Wardrobe"], summary="List wardrobe items")
async def list_wardrobe(
    category: Optional[str] = Query(None, description="Tops, Bottoms, Footwear or Accessories"),
    status: Optional[str] = Query(None, description="Clean or In Laundry"),
    q: Optional[str] = Query(None, description="Search name, color, occasion, type or season"),
):
    return db.list_items(category=category, status=status, q=q)


@app.get("/api/wardrobe/stats", response_model=WardrobeStats, tags=["Wardrobe"], summary="Closet statistics")
async def wardrobe_stats():
    return db.get_stats()


@app.post("/api/wardrobe", response_model=WardrobeItem, status_code=201, tags=["Wardrobe"], summary="Add an item")
async def create_item(data: WardrobeItemCreate):
    return db.create_item(data)


@app.post("/api/wardrobe/bulk", response_model=list[WardrobeItem], status_code=201, tags=["Wardrobe"],
          summary="Add several items at once")
async def create_items_bulk(req: BulkCreateRequest):
    return db.create_items(req.items)


@app.post("/api/wardrobe/log-wear", response_model=list[WardrobeItem], tags=["Wardrobe"],
          summary="Log that items were worn today")
async def log_wear(req: LogWearRequest):
    return db.log_wear(req.item_ids)


@app.get("/api/wardrobe/{item_id}", response_model=WardrobeItem, tags=["Wardrobe"], summary="Get one item")
async def get_item(item_id: str):
    item = db.get_item(item_id)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Item '{item_id}' was not found.")
    return item


@app.patch("/api/wardrobe/{item_id}", response_model=WardrobeItem, tags=["Wardrobe"], summary="Update an item")
async def update_item(item_id: str, patch: WardrobeItemUpdate):
    item = db.update_item(item_id, patch)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Item '{item_id}' was not found.")
    return item


@app.delete("/api/wardrobe/{item_id}", status_code=204, tags=["Wardrobe"], summary="Delete an item")
async def delete_item(item_id: str):
    if not db.delete_item(item_id):
        raise HTTPException(status_code=404, detail=f"Item '{item_id}' was not found.")
    return Response(status_code=204)


# --------------------------------------------------------------------------- weather
@app.get("/api/weather", response_model=Weather, tags=["Weather"], summary="Current weather for a city")
async def weather(city: str = Query(config.DEFAULT_CITY, max_length=80)):
    return await get_weather(city)


# --------------------------------------------------------------------------- scanner
@app.post("/api/scan", response_model=ScanResult, tags=["Scanner"], summary="Detect clothing items in a photo")
async def scan(file: UploadFile = File(...), mode: ScanMode = Form("auto")):
    """Upload a photo; returns editable detected items. Outfit photos are cropped per item."""
    img = await _read_image(file)
    source_path = image_utils.save_image(img, "scan")
    result = await gemini_ai.scan_clothing(img, mode, file.filename or "")
    for item in result.items:
        item.image_url = source_path
        if result.mode == "outfit" and item.bbox and len(item.bbox) == 4:
            try:
                item.image_url = image_utils.save_image(image_utils.crop_bbox(img, item.bbox), "item")
            except Exception as exc:
                log.warning("crop failed for %s: %s", item.temp_id, exc)
    result.image_url = source_path
    return result


# --------------------------------------------------------------------------- stylist
@app.post("/api/recommend", response_model=Outfit, tags=["Stylist"], summary="Generate an outfit")
async def recommend(req: RecommendRequest):
    items = db.list_items()
    wx = await get_weather(req.city) if req.adapt_weather else None
    return await gemini_ai.generate_outfit(items, req, wx)


@app.post("/api/score", response_model=OutfitRating, tags=["Stylist"], summary="Rate a chosen outfit")
async def score(req: ScoreRequest):
    selected = db.get_items_by_ids(req.item_ids)
    if not selected:
        raise HTTPException(status_code=404, detail="None of the selected items exist in your wardrobe.")
    wx = await get_weather(req.city) if req.city else None
    return await gemini_ai.rate_outfit(selected, req.occasion, wx, db.list_items())


@app.post("/api/tryon", response_model=TryOnResult, tags=["Stylist"], summary="Render a virtual try-on preview")
async def tryon_render(
    item_ids: str = Form(..., description="JSON array of wardrobe item ids"),
    model_kind: str = Form("avatar"),
    model_id: str = Form(""),
    body: str = Form("{}", description="JSON BodyParams"),
    photo: Optional[UploadFile] = File(None),
):
    try:
        ids = json.loads(item_ids)
        if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
            raise ValueError
    except ValueError:
        raise HTTPException(status_code=400, detail="item_ids must be a JSON array of item id strings.")
    if model_kind not in ("avatar", "studio", "custom", "photo"):
        raise HTTPException(status_code=400, detail="model_kind must be avatar, studio, custom or photo.")
    try:
        params = BodyParams(**json.loads(body or "{}"))
    except (ValueError, TypeError, ValidationError):
        raise HTTPException(status_code=400, detail="body must be a JSON object with valid BodyParams fields.")
    items = db.get_items_by_ids(ids)
    if not items:
        raise HTTPException(status_code=404, detail="None of the selected items exist in your wardrobe.")
    img = await _read_image(photo) if photo is not None and photo.filename else None
    return await tryon.render_tryon(items, model_kind, model_id, params, img)


# --------------------------------------------------------------------------- planner
@app.post("/api/plan/trip", response_model=PackingPlan, tags=["Planner"], summary="Build a trip packing plan")
async def plan_trip(req: TripRequest):
    wx = await get_weather(req.city)
    return await gemini_ai.plan_trip(db.list_items(), req, wx)


@app.post("/api/shop/analyze", response_model=ShoppingAnalysis, tags=["Planner"],
          summary="Should I buy this? Duplicate check and compatibility")
async def shop_analyze(file: UploadFile = File(...)):
    img = await _read_image(file)
    path = image_utils.save_image(img, "shop")
    analysis = await gemini_ai.analyze_purchase(img, db.list_items(), file.filename or "")
    analysis.image_url = path
    analysis.detected.image_url = path
    return analysis


# --------------------------------------------------------------------------- MCP (streamable HTTP)
app.mount("/mcp", mcp_app)
