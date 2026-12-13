# AGENTS.md — Codebase Guide for AI Assistants

> **Read this first.** This guide is for AI coding agents working on **Wardrobe AI**. It explains what the app does, where everything lives, how the pieces connect, and which rules must not be broken. `README.md` is the human-facing guide to setup and features. This file is the engineering map.

---

## 1. What this project is

**Wardrobe AI** is a full-stack "digital closet + AI stylist + privacy-first virtual try-on" web app. Users can:

- scan clothing photos with AI detection (single item or full outfit), review the detected items, and save them
- manage their wardrobe and mark each piece **Clean** or **In Laundry** (items in the laundry are never suggested)
- generate outfits by occasion, mood and weather, or pick them by hand (DIY); every outfit gets a **rating out of 10** with colour-harmony feedback
- preview looks as a **flat-lay lookbook** or on SVG **avatars, studio mannequins, or a body-shape builder** with live height and waist morphing
- plan capsule packing lists for trips and check whether a new purchase duplicates something they own
- query the closet from an **MCP server** (tools and a resource) for AI clients

The app **must keep working without API keys or a backend**. That three-layer fallback design (§5) is the most important architectural idea in the repo.

---

## 2. Tech stack (installed versions)

| Layer | Technology |
|---|---|
| Frontend | React 18.3, TypeScript 5.6 (strict), Vite 6.4, Tailwind CSS **3.4** (config-file based, not v4), Framer Motion 11.18, lucide-react 0.468, html-to-image 1.11 |
| Backend | Python 3.12, FastAPI 0.168, Uvicorn 0.56, Pydantic 2.14, Pillow 13, httpx 0.29, python-multipart, python-dotenv |
| Database | SQLite through the stdlib `sqlite3` module, no ORM. File: `backend/wardrobe.db`, auto-created and seeded. |
| AI | Google Gemini via `google-genai` 3.9. Model `gemini-2.5-flash` with Pydantic `response_schema` structured output; `gemini-2.5-flash-image` for the opt-in photo try-on. |
| Weather | OpenWeatherMap (with a key), then keyless Open-Meteo, then a deterministic mock |
| MCP | Official Python `mcp` SDK **1.30 (pinned `<2`)**, using `FastMCP` |
| Routing | **No router library.** Views are switched by a `view` state in React context. |
| Tests | **No automated test suite exists yet** (see §11 for how to verify). |

---

## 3. Commands

```bash
# Backend (from backend/)
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env               # optional keys
uvicorn main:app --reload          # http://localhost:8000, Swagger at /docs

# MCP server (from backend/)
mcp dev wardrobe_mcp_server.py     # MCP Inspector (needs npx)
python wardrobe_mcp_server.py      # stdio server for MCP clients

# Frontend (from frontend/)
npm install && npm run dev         # http://localhost:5173
npx tsc -p tsconfig.app.json --noEmit   # type-check, must be clean
npm run build                           # tsc -b + vite build, must pass
```

Ports: backend **8000**, frontend **5173**, MCP over HTTP at **`http://localhost:8000/mcp/`**. Keep the trailing slash, because `/mcp` redirects.

---

## 4. Repository map

```
sans/
├── AGENTS.md                     ← this file
├── README.md                     ← human setup + feature guide
├── .gitignore                    ← ignores .env, .venv, node_modules, wardrobe.db, uploads/*
│
├── backend/
│   ├── main.py                   ★ FastAPI app: all routes, CORS, /uploads static, MCP mount, /api/health
│   ├── config.py                 ★ Loads backend/.env; paths, keys, model names, CORS origins, MAX_IMAGE_WIDTH=1024
│   ├── models.py                 ★ ALL Pydantic models + enum constant lists (mirrors frontend/src/types.ts)
│   ├── database.py               SQLite CRUD, stats, log_wear, auto-seed from data/seed_wardrobe.json
│   ├── wardrobe_mcp_server.py    ★ FastMCP server (6 tools + 1 resource), also mounted inside main.py
│   ├── requirements.txt          mcp is pinned <2 (FastMCP API)
│   ├── .env.example              GEMINI_API_KEY, GEMINI_MODEL, GEMINI_IMAGE_MODEL, OPENWEATHER_API_KEY, DEFAULT_CITY, CORS_ORIGINS
│   ├── data/seed_wardrobe.json   20 demo items (DUPLICATED in frontend/src/data/seedWardrobe.json)
│   ├── uploads/                  Stored images: scan-*, item-* (crops), shop-*, tryon-*  (git-ignored except .gitkeep)
│   └── services/
│       ├── gemini_ai.py          ★ Gemini calls: structured output, coercion, retry/backoff, cache, rules fallback
│       ├── stylist.py            ★ Deterministic rules engine (outfits, rating, trip plan, purchase, heuristic scan)
│       ├── similarity.py         Colour maths, colour naming, find_similar(), duplicate_message()
│       ├── tryon.py              Try-on render: Gemini image model (photo + key) or Pillow composite
│       ├── weather.py            OpenWeatherMap → Open-Meteo → mock, 10-min in-memory cache
│       ├── image_utils.py        Upload validation, EXIF fix, RGB, resize to 1024px, save, crop by bbox
│       └── ai_cache.py           SQLite `ai_cache` table for Gemini responses (sha256 keys)
│
└── frontend/
    ├── index.html                Google Fonts: Plus Jakarta Sans + Instrument Serif
    ├── tailwind.config.js        ★ Design tokens (colors, fonts, shadows, keyframes)
    ├── vite.config.ts            Port 5173; vendor chunk splitting (react / motion / icons)
    └── src/
        ├── main.tsx              Entry: <AppProvider><App/></AppProvider>
        ├── App.tsx               ★ Shell: Navbar, page transitions, StatusBadge, modal, Toaster
        ├── types.ts              ★ ALL shared TS types + enum arrays + AppContextValue (mirrors models.py)
        ├── index.css             ★ Tailwind layers + component classes (.card, .btn-primary, .scan-beam, …)
        ├── store/AppContext.tsx  ★ Global state + actions (useApp), optimistic updates, health polling, toasts
        ├── services/api.ts       ★ REST client with timeouts + transparent offline fallback
        ├── data/seedWardrobe.json  Offline seed (same content as the backend seed)
        ├── lib/
        │   ├── localEngine.ts    ★ TypeScript port of the stylist for offline mode (keep in sync with stylist.py)
        │   ├── body.ts           Parametric body geometry → SVG paths for the try-on figure
        │   ├── motion.ts         Framer Motion presets (pageMotion, stagger, pillSpring, drawer)
        │   ├── utils.ts          cn, uid, computeStats, colour helpers, downscaleImage, fileToDataUrl
        │   └── config.ts         API_BASE (VITE_API_URL), mediaUrl(), DEFAULT_CITY, STORAGE_KEYS
        ├── views/                One file per page (default export, no props)
        │   ├── HomeView.tsx      Hero + Closet Pulse + Today's Look + Laundry check
        │   ├── UploadView.tsx    "Scan" page: multi-item AI scanner
        │   ├── WardrobeView.tsx  Grid, filters, search, detail drawer
        │   ├── StudioView.tsx    AI/DIY outfit generator + previews (most complex page)
        │   └── PlannerView.tsx   Trip packing + "Should I buy this?"
        └── components/
            ├── common/ItemImage.tsx   ★ ALWAYS use for clothing photos (shimmer + SVG garment fallback)
            ├── layout/   Navbar, WeatherPill (editable city), StatusBadge, SystemStatusModal, Toaster, Footer
            ├── home/     Hero, ClosetPulse, CountUp, TodaysLook, LaundryCheck
            ├── wardrobe/ ItemCard, ItemDrawer (edit/log wear/delete), StatusSwitch (Clean/Laundry toggle)
            ├── upload/   DropZone, ModeSelector, SampleChips, samples.ts, ScanPreview (laser + bboxes),
            │             ScanSkeletons, DetectedItemCard (editable), SaveSuccess (checkmark animation)
            ├── studio/   ControlsPanel, Segmented (layoutId pill control), DiyPicker, RatingCard,
            │             PreviewPanel (Flat-lay / Try-On tabs), FlatLayBoard (PNG export)
            ├── tryon/    TryOnPanel, TryOnStage, BodyFigure, GarmentLayers, avatars (4 avatars + 3 studio models),
            │             ModelPicker, BodyBuilder, PhotoModeDrawer, useAnimatedMetrics
            └── planner/  TripPlanner, ShoppingHelper, ScoreRing
```

★ = the files you will touch most often.

---

## 5. Architecture and the three-layer fallback

```
Browser (React)
  └─ services/api.ts ──HTTP──► FastAPI main.py ──► services/gemini_ai.py ──► Google Gemini
        │                           │                   │ (no key / error / 4 failed retries)
        │                           │                   └──► services/stylist.py   (rules engine)
        │                           ├──► database.py (SQLite)
        │                           ├──► services/weather.py ──► OpenWeatherMap → Open-Meteo → mock
        │                           └──► /mcp/  (FastMCP streamable HTTP; same object as wardrobe_mcp_server.py)
        │
        └─ (network error / timeout / 5xx) ──► lib/localEngine.ts + localStorage item store
```

1. **Gemini configured.** Structured JSON calls with retry and backoff; successful responses are cached in SQLite.
2. **No key or Gemini failure.** `gemini_ai.py` returns `stylist.py` results. AI endpoints **never return 500 because Gemini failed**.
3. **Backend unreachable.** `api.ts` silently switches to `localEngine.ts` and a `localStorage` wardrobe. The UI shows an amber "Offline Demo Mode" pill.

Every result carries a `source` field (`'gemini' | 'rules' | 'local'`, or `'gemini' | 'fallback'` for scans), and the UI shows it as a badge. Preserve this whenever you add a feature.

---

## 6. The shared contract (most important rule)

`frontend/src/types.ts` and `backend/models.py` **mirror each other exactly**. Field names are snake_case on both sides, and JSON is passed through unchanged.

**Core entity: `WardrobeItem`**

| Field | Type | Notes |
|---|---|---|
| `id` | str | `itm-001`…`itm-020` for seed items; new items get `itm-` + 8 hex characters |
| `name` | str | |
| `category` | `Tops \| Bottoms \| Footwear \| Accessories` | |
| `type` | str | e.g. Shirt, T-Shirt, Hoodie, Jacket, Jeans, Sneakers, Watch (see `ITEM_TYPES`) |
| `color` / `color_hex` | str / `#RRGGBB` | |
| `season` | `All-Season \| Summer \| Winter \| Monsoon \| Spring/Autumn` | |
| `occasion` | `College / Everyday \| Smart Casual \| Party / Night Out \| Formal / Presentation \| Ethnic / Festive` | primary occasion |
| `formality` | `Casual \| Smart Casual \| Formal \| Athleisure \| Festive` | |
| `warmth` | int 0–5 | 0 = accessory, 5 = heavy layer; drives weather adaptation |
| `status` | `Clean \| In Laundry` | **Laundry items must never appear in generated outfits or packing plans** |
| `wear_count`, `last_worn`, `created_at` | int, ISO string or null, ISO string | timestamps are UTC ending in `Z` |
| `image_url` | str | absolute URL, `/uploads/...` path, or `data:` URL (offline) |

**Outerwear rule:** a Top whose `type` is in `OUTERWEAR_TYPES` (Jacket, Blazer, Hoodie, Overshirt, Sweater, Sweatshirt) fills the outfit's `outerwear` slot.

Other contract types: `Weather`, `DetectedItem` (bbox is **normalized `[x, y, w, h]` in 0–1**), `ScanResult`, `Outfit` (`top, outerwear, bottom, footwear, accessories[]`, `rating`, `source`), `OutfitRating` (breakdown labels are exactly **"Color Harmony", "Occasion Fit", "Weather Fit", "Silhouette Balance"**), `PackingPlan`, `ShoppingAnalysis`, `TryOnResult`, `SystemStatus`, `AppContextValue`.

### Adding or changing a field touches all of these:
1. `backend/models.py` (model, plus the Create/Update models if the field is editable)
2. `frontend/src/types.ts`
3. `backend/database.py` (the `CREATE TABLE` plus a migration, or delete the dev `wardrobe.db` so it reseeds)
4. **Both** seed files: `backend/data/seed_wardrobe.json` and `frontend/src/data/seedWardrobe.json`
5. `services/stylist.py` **and** `lib/localEngine.ts`, if the field affects styling
6. `services/gemini_ai.py` schemas and prompts, if Gemini should produce or consume it
7. UI: `wardrobe/ItemDrawer.tsx` (editing) and `upload/DetectedItemCard.tsx` (scan confirmation)

---

## 7. Backend in detail

### 7.1 Routes (`main.py`)
| Method | Path | Flow |
|---|---|---|
| GET | `/api/health` | `SystemStatus`: lightweight internal check per endpoint, with latency; MCP tools/resources introspected live with `await mcp.list_tools()` / `list_resources()` |
| GET | `/api/wardrobe?category=&status=&q=` | `database.list_items` (q matches name/color/occasion/type/season) |
| GET | `/api/wardrobe/stats` | `database.get_stats` |
| POST | `/api/wardrobe`, `/api/wardrobe/bulk` | `create_item(s)` → 201 |
| POST | `/api/wardrobe/log-wear` | `{item_ids}`: wear_count +1, last_worn = now |
| GET/PATCH/DELETE | `/api/wardrobe/{item_id}` | 404 if missing; PATCH applies only the fields that were sent (`exclude_unset`) |
| GET | `/api/weather?city=` | `weather.get_weather` |
| POST | `/api/scan` (multipart `file`, `mode`=auto/single/outfit) | `load_upload` (400 on bad image) → `save_image` → `gemini_ai.scan_clothing` → outfit mode: crop each bbox to `item-*.jpg` |
| POST | `/api/recommend` | all items + optional weather → `gemini_ai.generate_outfit` |
| POST | `/api/score` | `get_items_by_ids` → `gemini_ai.rate_outfit` |
| POST | `/api/tryon` (multipart: `item_ids` JSON string, `model_kind`, `model_id`, `body` JSON string, optional `photo`) | `tryon.render_tryon` |
| POST | `/api/plan/trip` | `gemini_ai.plan_trip` |
| POST | `/api/shop/analyze` (multipart `file`) | `gemini_ai.analyze_purchase` |
| static | `/uploads/*` | served from `backend/uploads` |
| mount | `/mcp` | `mcp.streamable_http_app()`, with `streamable_http_path="/"`; its `session_manager.run()` runs inside the FastAPI lifespan |

⚠️ **Route order:** `/api/wardrobe/stats` and `/api/wardrobe/log-wear` are declared **before** `/api/wardrobe/{item_id}`. Keep it that way.

### 7.2 Database (`database.py`)
- One table, `wardrobe_items`, whose columns match `WardrobeItem`. Indexes on `category` and `status`.
- A new connection per call, `row_factory=sqlite3.Row`, WAL mode. Every function returns Pydantic models.
- `init_db()` creates the schema and seeds from `data/seed_wardrobe.json` **only when the table is empty**. To reset the dev data, delete `backend/wardrobe.db*`.
- `services/ai_cache.py` lazily creates its own table, `ai_cache(key, value, created_at)`, in the same DB file.
- The DB path can be overridden with the `WARDROBE_DB_PATH` env var. That's useful for tests, so you don't touch dev data.

### 7.3 Services
| File | Responsibility | Key functions |
|---|---|---|
| `gemini_ai.py` | All Gemini calls. **Never raises**: falls back to `stylist`. | `is_configured()`, `last_error()`, `scan_clothing(img, mode, filename_hint)`, `generate_outfit(items, req, weather)`, `rate_outfit(selected, occasion, weather, all_items)`, `plan_trip(...)`, `analyze_purchase(img, items, filename_hint)` |
| `stylist.py` | Pure, deterministic rules engine; uses **only Clean items**. | `recommend_outfit`, `score_outfit`, `plan_trip`, `analyze_purchase`, `heuristic_detect`, `analyze_harmony`, `harmony_for` |
| `similarity.py` | Colour distance and naming, token similarity, duplicate summaries | `nearest_color_name`, `color_similarity`, `find_similar(items, description, color, category, limit)`, `duplicate_message` |
| `tryon.py` | Look-preview image. **Never raises.** | `render_tryon(items, model_kind, model_id, body, photo)` |
| `weather.py` | Weather with fallbacks. **Never raises.** | `get_weather(city)`, `mock_weather(city)` |
| `image_utils.py` | Pillow helpers | `load_upload(raw)` (raises `ValueError` → 400), `save_image`, `crop_bbox`, `open_stored`, `image_to_jpeg_bytes` |
| `ai_cache.py` | Response cache | `make_key(*parts)`, `cache_get(key, max_age_s)`, `cache_set(key, value)` |

**Gemini implementation notes (`gemini_ai.py`):**
- Response schemas (`ScanSchema`, `OutfitSchema`, `RatingSchema`, `TripSchema`, `PurchaseSchema`) **deliberately use plain `str` fields, not `Literal`**, so the API's schema converter accepts them. Values are then mapped onto the allowed enum values with `_coerce()` and synonym tables. Keep that pattern.
- Bounding boxes come back as Gemini `box_2d` `[ymin, xmin, ymax, xmax]` in 0–1000 and are converted to normalized `[x, y, w, h]`.
- Retries cover `{429, 500, 503}`: up to 3 retries with exponential backoff plus jitter, then fallback.
- Cache keys include the task, model, inputs (images as sha256) and `variant`. `RecommendRequest.variant` is bumped by the UI to get a fresh suggestion.
- Outfit IDs returned by Gemini are checked: the item must exist, be Clean, and be in the right category. Gaps are filled by the stylist.

**Stylist rules worth knowing:**
- Weather: at ≥26 °C, skip layers with warmth ≥3; at ≤16 °C, add a layer; when it rains, prefer boots and darker bottoms and drop sunglasses.
- Each occasion maps to a target formality; mood adds bonuses (Minimal = neutrals, Streetwear = tees/hoodies/sneakers, Bold = saturated statement pieces, Cozy = warmth, Sharp = formal pieces plus a watch).
- Advice is **exactly one sentence** that names concrete clean closet items not already in the outfit.
- `plan_trip` makes `max(3, days)` outfits from a 5–8 piece capsule. When there are more outfits than days, they're spread across the real days (2 days gives day 1, 1, 2), never an invented extra day.
- `heuristic_detect` (no-Gemini scanning) samples region colours, rejects background colours, and uses **filename keyword hints** (for example, `sample-black-crew-neck-tee.jpg`). It's approximate on purpose.

### 7.4 MCP server (`wardrobe_mcp_server.py`)
- `mcp = FastMCP("Wardrobe AI", ...)`. It inserts its own directory into `sys.path` and calls `init_db()` on import, so it runs from any working directory.
- Tools: `search_wardrobe(category, occasion, color, clean_only)`, `get_city_weather(city)` (async), `log_worn_outfit(item_ids)`, `find_similar_items(description, color)`, `check_duplicates(name, category, color)`, `suggest_outfit(occasion, mood, city)` (rules engine only, no Gemini).
- Resource: `wardrobe://inventory-summary` (markdown).
- The **same `mcp` object** is imported by `main.py` and mounted at `/mcp`. A new `@mcp.tool()` automatically shows up in `/api/health` and in the frontend's System Status modal.
- ⚠️ **Do not upgrade to `mcp>=2`.** Version 2 renamed `FastMCP` to `MCPServer` and changed APIs.

### 7.5 Configuration (`config.py`, `backend/.env`)
Keys are read **only** from `backend/.env` with python-dotenv. Never hard-code keys or commit `.env`. `gemini_configured()` and `weather_configured()` report whether each key is set. Every uploaded image is resized to **max 1024 px wide**; raw uploads over 15 MB are rejected.

---

## 8. Frontend in detail

### 8.1 State and navigation
- **No router.** `AppContext` holds `view: 'home' | 'upload' | 'wardrobe' | 'studio' | 'planner'`; `setView()` navigates.
- Use `useApp()` (from `store/AppContext.tsx`) for everything global:
  - `items`, `stats`, `addItems`, `updateItem`, `toggleStatus`, `logWear`, `deleteItem`
  - `city` / `setCity`, `weather`, `backendOnline`, `status`, `refreshStatus`
  - `studioOutfit` / `openInStudio(outfit)` (hands an outfit from Home to the Studio)
  - `toast(message, kind)`
- Mutations are **optimistic with rollback** and show an error toast on failure. `addItems` toasts **and rethrows**, so callers catch the error to stay on the form; don't toast twice.
- Health is polled every 30 s. The city is persisted in `localStorage` (default "Gwalior").

### 8.2 API layer (`services/api.ts`)
- Exports `api` (one method per endpoint) and `ApiError`.
- Timeouts: health 3 s, CRUD 8 s, AI calls 45 s, try-on 60 s; capped at 2.5 s while the backend is known to be offline.
- **Network error, timeout or 5xx → offline fallback** (`localEngine` plus the localStorage store). **4xx → throws `ApiError`** with the server's `detail`.
- Image uploads are downscaled in the browser to 1024 px before sending.
- `localStorage` keys: `wardrobe-ai:items:v1` (offline wardrobe), `wardrobe-ai:city`, `wardrobe-ai:saved-looks` (Studio "Save look").

### 8.3 Offline engine (`lib/localEngine.ts`)
A TypeScript port of `stylist.py` plus browser-only pieces: `recommendOutfit`, `scoreOutfit`, `planTrip`, `analyzePurchase`, `heuristicScan(file, mode)` (canvas colour sampling and data-URL crops), `mockWeather`, `fetchOpenMeteo` (direct, keyless). **When you change styling logic in `stylist.py`, mirror it here** (and the reverse).

### 8.4 Try-on system
- `lib/body.ts`: `metricsFor(BodyParams)` computes shoulder, waist and hip widths and torso and leg lengths from shape preset + `height_cm` (150–195) + `waist_in` (24–42). Path builders (`torsoPath`, `armPath`, `legPath`, …) produce SVG paths in a 300×660 viewBox.
- `useAnimatedMetrics` eases the numeric metrics every animation frame, which makes the silhouette morph live. **Its `target` must stay memoized** (see `TryOnPanel`), or it re-renders endlessly.
- `GarmentLayers.tsx` draws garments from the same geometry, tinted with each item's `color_hex`, so clothes follow the body.
- `avatars.tsx`: `AVATARS` (avatar-aarav, avatar-naina, avatar-zara, avatar-kofi) and `STUDIO_MODELS` (studio-classic, studio-athletic, studio-petite). All are inline SVG; there are no image assets.
- "Render Look Preview" calls `/api/tryon`. On `image_url: null` / `method: 'local'`, the live SVG preview stays on screen. Personal photos stay in the browser (an object URL) until the user renders.

### 8.5 Design system (judged visually; follow it)
- **Aesthetic:** light editorial minimalism (Apple / Pinterest / Linear Light). No dark mode, no neon, no clutter.
- **Tokens** (`tailwind.config.js`):
  - colours: `canvas #FAFAFA`, `surface #FFF`, `ivory #F4F4F6`, `line #E5E7EB`, `ink #111827`, `muted #6B7280`, `accent #4F46E5` (indigo), `sage #10B981`, `amber #F59E0B`
  - fonts: `font-sans` = Plus Jakarta Sans, `font-serif` = Instrument Serif
  - shadows: `shadow-soft`, `shadow-lift`
- **Colour semantics:** indigo `accent` is **only** for primary AI actions and active states; `sage` means Clean/Ready; `amber` means In Laundry or styling highlights.
- **CSS component classes** (`index.css`):
  - surfaces: `card`, `card-muted`, `glass`, `card-hover` (−4px lift)
  - text: `heading-serif`, `eyebrow`, `label`
  - buttons: `btn-primary`, `btn-dark`, `btn-secondary`, `btn-ghost`, `btn-sm`
  - inputs: `input`, `select`
  - badges: `chip`, `badge-clean`, `badge-laundry`, `badge-ai`
  - effects: `skeleton` (shimmer), `scan-beam` + `scan-grid` (AI scanning laser)
- **Motion** (`lib/motion.ts`):
  - pages and tabs: `pageMotion` (opacity + y 12 px, 0.35 s, easeOut)
  - grids: `staggerContainer` / `staggerItem` (staggerChildren 0.05)
  - shared `layoutId` pills: `pillSpring`; **each pill group needs a unique `layoutId`**
  - slide-overs: `drawerVariants`
- Page container: `mx-auto max-w-7xl px-4 sm:px-6 lg:px-8`. Icons: lucide 16–20 px, stroke 1.75.
- Show loading states as skeletons, not spinners. Never use `window.alert/confirm/prompt`: use inline confirmations and `toast()`.

---

## 9. Invariants and gotchas (read before editing)

1. **`App.tsx` wraps each view in `<PresenceContext.Provider value={null}>`.** Don't remove it. Without it, framer-motion `layoutId` elements inside a view keep the page exit from completing (`AnimatePresence mode="wait"`), and navigating away from a view leaves a blank page. Nested `<AnimatePresence>` blocks inside views still work.
2. **`ItemImage` keys its load state by URL** and checks `img.complete` in a layout effect. Don't change it back to `useEffect(() => setLoaded(false), [src])`, because cached images would stay invisible (opacity 0).
3. **Always render clothing photos with `components/common/ItemImage.tsx`.** It handles shimmer, fade-in, `/uploads` URL resolution (`mediaUrl`), and a tinted SVG garment fallback.
4. **framer-motion 11.18 types reject `pathLength` in `Variants`.** For stroke-draw animations, use the SVG `pathLength={1}` attribute + `strokeDasharray="1"` and animate `strokeDashoffset` (see `upload/SaveSuccess.tsx`), with a starting value set in `style`.
5. **Mobile grids:** a CSS grid that only defines columns at `lg:` needs `grid-cols-1` as its base. Otherwise its implicit column grows wider than the phone screen.
6. **Fixed and sticky UI in the bottom-right corner** collides with the `StatusBadge` (`fixed bottom-4 right-4`). Place sticky bars at `bottom-[4.5rem]` or more.
7. **The seed data lives in two files.** Keep `backend/data/seed_wardrobe.json` and `frontend/src/data/seedWardrobe.json` identical.
8. **Clean-only:** generators, packing plans and DIY scoring suggestions must skip `status === 'In Laundry'`.
9. **AI endpoints must never 500 because of Gemini.** Wrap new AI work in the same "try Gemini, otherwise rules" pattern, and return a `source` label.
10. **Keys:** read only through `config.py` from `backend/.env`. The frontend never sees API keys.
11. **Uploads:** always go through `image_utils.load_upload()`, which does the 1024 px resize, EXIF fix and validation, before saving or sending to Gemini.
12. **TypeScript is strict** with `noUnusedLocals` / `noUnusedParameters`. Avoid `any`. `npx tsc -p tsconfig.app.json --noEmit` must stay clean.
13. Python modules import each other as **top-level modules** (`from models import ...`, `from services import stylist`). Run Python from inside `backend/`.

---

## 10. Recipes

**Add a REST endpoint**
1. Add request/response models to `models.py`, mirrored in `types.ts`.
2. Add the route in `main.py`, with `response_model`, `tags` and `summary` (they appear in Swagger).
3. Put the logic in `services/`. If AI is involved, add a rules fallback in `stylist.py`.
4. Add a `_timed("METHOD", "/api/...", "description", check_fn)` entry to the endpoint list inside the `/api/health` handler in `main.py`.
5. Add an `api.<method>()` in `services/api.ts`, with an offline fallback in `localEngine.ts`.
6. Add it to the offline endpoint list in `api.ts`'s `offlineStatus()` so the status modal stays accurate.

**Add an MCP tool**
- Add an `@mcp.tool()` function with type hints and a clear docstring (MCP Inspector displays it) in `wardrobe_mcp_server.py`.
- It's exposed over stdio and `/mcp/` automatically, and listed in `/api/health`.
- Also add it to the offline tool list in `api.ts` → `offlineStatus()`.

**Add a page or view**
1. Create `views/NewView.tsx` (default export, no props, use `useApp()`).
2. Add the id to `ViewId` in `types.ts`.
3. Register it in the `VIEWS` map in `App.tsx` and add an entry (`{ id, label, icon }`) to the nav items array in `components/layout/Navbar.tsx`.
4. Don't add a page transition inside the view (`App` does that). Inner tabs use `AnimatePresence mode="wait"` + `pageMotion`.

**Change styling rules**
- Edit `services/stylist.py` **and** `lib/localEngine.ts`.
- Keep the breakdown labels, score ranges (0–10, one decimal) and the one-sentence advice.

**Reset demo data**
- Stop the backend, delete `backend/wardrobe.db*` and `backend/uploads/*` (keep `.gitkeep`), then restart; it reseeds 20 items.
- In the browser, clear `localStorage` (`wardrobe-ai:*`) to reset the offline cache.

---

## 11. Verifying changes (there is no test suite)

1. Frontend: `npx tsc -p tsconfig.app.json --noEmit` and `npm run build` must both pass.
2. Backend: `python -m compileall -q main.py database.py models.py config.py wardrobe_mcp_server.py services`.
3. Run the API against a throwaway DB so dev data isn't touched: `WARDROBE_DB_PATH=/tmp/test.db uvicorn main:app --port 8020`. Then call each endpoint:
   - `GET /api/health`: all endpoints `ok`, 6 MCP tools, MCP `active`
   - wardrobe CRUD, `log-wear`, stats
   - `POST /api/recommend` for every occasion: top, bottom and footwear filled, no laundry items
   - `/api/scan` with a real JPEG (`mode=outfit`): the stored image is ≤1024 px wide
   - `/api/plan/trip`: ≥3 outfits, every item id inside the capsule
   - `/api/shop/analyze` and `/api/tryon`
   - MCP over HTTP: POST a JSON-RPC `initialize` to `/mcp/` with `Accept: application/json, text/event-stream`
4. MCP over stdio: connect with `mcp.client.stdio.stdio_client` and call `list_tools`, `search_wardrobe`, and read `wardrobe://inventory-summary`.
5. UI: navigate between **all** views, including **after** clicking pills/tabs in Studio and Wardrobe (this catches gotcha #1). Check a 390 px-wide viewport for horizontal overflow, and stop the backend to confirm Offline Demo Mode still works.

Adding `pytest` tests for `stylist.py` / `similarity.py` and the API (FastAPI `TestClient` with `WARDROBE_DB_PATH`) would be a valuable next step.

---

## 12. Known limitations and current state

- **The Gemini paths haven't been exercised with a real key.** Request construction was verified up to Google's auth rejection, and the fallback works. Test with a real `GEMINI_API_KEY` before relying on AI scanning or the AI try-on render.
- Heuristic (no-Gemini) scanning is approximate; shoe colours are often wrong, for example.
- The seed closet has **no Ethnic/Festive pieces**, so that occasion falls back to the most formal items and says so.
- With only 20 seed items, mood changes outfits only modestly.
- The app has no authentication: single-user, local-first.
- `frontend/node_modules` may be missing in a fresh copy. Run `npm install` first.
