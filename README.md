# Wardrobe AI

**An intelligent digital closet, personal AI stylist, and privacy‑first virtual outfit preview platform.**

Wardrobe AI digitizes your closet from photos, keeps track of what's clean and what's in the laundry, builds weather‑aware outfits with a colour‑harmony score, previews looks on privacy‑safe avatars or a body‑shape mannequin, plans capsule packing lists for trips, and tells you whether that new piece is worth buying.

```
React 18 + TypeScript + Vite + Tailwind + Framer Motion  ──►  FastAPI + SQLite + Pillow
                                                                  ├─ Google Gemini (google-genai, structured JSON)
                                                                  ├─ OpenWeatherMap → Open‑Meteo → mock weather
                                                                  └─ MCP server (FastMCP) — stdio + streamable HTTP at /mcp
```

It works out of the box with **no API keys**: 20 demo wardrobe items are pre-loaded, weather falls back to the keyless Open‑Meteo service, and every AI feature has a deterministic rules engine behind it. If the backend isn't running at all, the frontend switches to an **Offline Demo Mode** with an in‑browser engine and `localStorage`.

---

## Quick start

You need **Python 3.10+** and **Node.js 18+**. Use two terminals.

### 1. Backend — FastAPI

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # optional: add GEMINI_API_KEY / OPENWEATHER_API_KEY
uvicorn main:app --reload
```

- API: <http://localhost:8000>
- Swagger UI: <http://localhost:8000/docs>
- On first start, `wardrobe.db` (SQLite) is created and seeded with 20 demo items.

### 2. MCP server — test in MCP Inspector

```bash
cd backend
source .venv/bin/activate
mcp dev wardrobe_mcp_server.py
```

This opens the MCP Inspector in your browser. It needs `npx`, which comes with Node.js. Click **Connect**, then try the tools under **Tools** and the resource under **Resources**.

The same server is also:
- runnable over stdio for Claude Desktop or any MCP client: `python wardrobe_mcp_server.py`
- mounted inside the FastAPI app as streamable HTTP at `http://localhost:8000/mcp/` (keep the trailing slash; `/mcp` redirects)

> `requirements.txt` pins `mcp<2`. The 2.x SDK renamed `FastMCP` to `MCPServer`, and this project targets the `FastMCP` API and `mcp dev` workflow.

### 3. Frontend — React

```bash
cd frontend
npm install && npm run dev
```

Open <http://localhost:5173>. To point it at another backend, create `frontend/.env` with `VITE_API_URL=http://host:port`.

---

## Environment variables (`backend/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | optional | Enables Gemini vision scanning, AI outfit generation, scoring, trip packing and duplicate analysis. Get one at <https://aistudio.google.com/apikey>. |
| `GEMINI_MODEL` | optional | Defaults to `gemini-2.5-flash`. |
| `GEMINI_IMAGE_MODEL` | optional | Defaults to `gemini-2.5-flash-image`; used for the opt-in AI try-on render with a personal photo. |
| `OPENWEATHER_API_KEY` | optional | Live weather from OpenWeatherMap. Without it, the keyless Open‑Meteo service is used, then a deterministic mock. |
| `DEFAULT_CITY` | optional | Defaults to `Gwalior`. |
| `CORS_ORIGINS` | optional | Comma-separated list of allowed frontend origins. |

Keys are read **only** from `backend/.env` through `python-dotenv`. `.env` is git-ignored, and `.env.example` is the template.

---

## Features

| View | What it does |
|---|---|
| **Home / Studio Overview** | Editorial hero with a privacy-first trust badge, Closet Pulse cards (total, clean, in laundry, most worn) and a **One‑Click Today's Look** built from today's weather and your clean clothes, with one tap to open it in the Try‑On Studio. |
| **Scan** | Drag-and-drop or sample photos. *Auto*, *Single Item* and *Full Outfit* modes. A scanning-laser animation plays while Gemini detects foreground clothing only, with bounding boxes. Each detected item becomes an editable card (category, colour, formality, season, occasion) before **Save All to Wardrobe**. |
| **Wardrobe** | Category pills with a shared `layoutId` indicator, search by colour, occasion or name, and a one-tap **Clean / In Laundry** switch (items in the laundry are skipped by the stylist). Opening a card shows a slide-over drawer where you can edit tags, log a wear or delete the item. |
| **Studio** | AI generation by occasion, mood and weather, or **DIY Mix & Match**. Each outfit gets a **rating out of 10** with a colour-harmony breakdown and one sentence of advice. Previews come as a **flat-lay lookbook** (exportable as PNG) or a **virtual try-on** on 4 illustrated avatars, 3 studio mannequins, or a **body-shape builder** (Rectangle, Inverted Triangle, Pear, Hourglass, plus height and waist sliders that reshape the silhouette in real time). There is also an opt-in personal photo mode with a one-click **Clear Photo**. |
| **Planner** | A **Trip & Event Packing Assistant** that builds a capsule from clean items only and shows how a few pieces combine into 3 or more daily outfits. A **"Should I Buy This?"** helper flags duplicates and gives a closet compatibility score with the exact items that pair with the new piece. |
| **Status pill** | Shows whether the API and MCP server are connected and opens a **System Status & MCP Inspector** modal: endpoint health and latency, the MCP tools with their signatures, and the resources. |

---

## API reference

Full interactive docs are at `/docs`.

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | System status, endpoint health, MCP tools and resources |
| GET | `/api/wardrobe` | List items (`?category=&status=&q=`) |
| GET | `/api/wardrobe/stats` | Closet pulse stats |
| POST | `/api/wardrobe` · `/api/wardrobe/bulk` | Create one or many items |
| GET · PATCH · DELETE | `/api/wardrobe/{id}` | Read, update or delete an item |
| POST | `/api/wardrobe/log-wear` | Increment wear counts for items worn today |
| GET | `/api/weather?city=` | Current weather |
| POST | `/api/scan` | Multi-item clothing detection from a photo (multipart: `file`, `mode`) |
| POST | `/api/recommend` | AI outfit for an occasion, mood and the weather |
| POST | `/api/score` | Rate a hand-picked outfit |
| POST | `/api/tryon` | Rendered or composited look preview |
| POST | `/api/plan/trip` | Capsule packing plan |
| POST | `/api/shop/analyze` | "Should I buy this?" analysis |

## MCP server (`backend/wardrobe_mcp_server.py`)

| Kind | Name | Description |
|---|---|---|
| Tool | `search_wardrobe(category, occasion, color, clean_only)` | Filter the closet |
| Tool | `get_city_weather(city)` | Current weather for a city |
| Tool | `log_worn_outfit(item_ids)` | Record that items were worn |
| Tool | `find_similar_items(description, color)` | Similarity search over the closet |
| Tool | `check_duplicates(name, category, color)` | Duplicate check before buying |
| Tool | `suggest_outfit(occasion, mood, city)` | Weather-aware outfit from the rules engine |
| Resource | `wardrobe://inventory-summary` | Counts, laundry list and most-worn items |

To use it from Claude Desktop, add this to `claude_desktop_config.json`, using absolute paths:

```json
{
  "mcpServers": {
    "wardrobe-ai": {
      "command": "/absolute/path/to/backend/.venv/bin/python",
      "args": ["/absolute/path/to/backend/wardrobe_mcp_server.py"]
    }
  }
}
```

---

## How the AI layer degrades gracefully

1. **Gemini configured.** Gemini `gemini-2.5-flash` is called with a Pydantic `response_schema`, which gives strict structured JSON. Rate limits (`429`) and overloads (`503`) are retried with exponential backoff and jitter. Successful responses are cached in SQLite in the `ai_cache` table.
2. **No key, or Gemini errors.** A deterministic rules engine (`services/stylist.py`) handles colour harmony, occasion and formality fit, weather adaptation, capsule building and duplicate detection. Photo scanning falls back to colour sampling plus filename hints.
3. **Backend unreachable.** The frontend runs a TypeScript port of the engine (`src/lib/localEngine.ts`), and your closet persists in `localStorage`.

Every uploaded image is resized with Pillow to a maximum width of **1024 px** before it is stored in `backend/uploads/` or sent to Gemini.

## Privacy

- Built-in avatars and studio mannequins let you preview outfits without uploading any photo of yourself.
- Personal photo mode is opt-in and stays in the browser until you click **Render Look Preview**. **Clear Photo** removes it immediately.
- Images are only sent to Google Gemini when you've added your own `GEMINI_API_KEY`.

## Project structure

```
backend/
  main.py                  FastAPI app: routes, CORS, static uploads, MCP mount, health
  config.py                .env loading and settings
  models.py                Pydantic models (mirrors frontend/src/types.ts)
  database.py              SQLite access, auto-seeding
  wardrobe_mcp_server.py   FastMCP server (tools and resource)
  services/
    gemini_ai.py           Gemini structured-output calls with retry, cache and fallback
    stylist.py             Deterministic styling rules engine
    tryon.py               Look-preview rendering (Gemini image model or Pillow composite)
    similarity.py          Colour maths and similarity / duplicate detection
    weather.py             OpenWeatherMap → Open-Meteo → mock
    image_utils.py         Pillow validation, resizing to 1024 px, cropping
    ai_cache.py            SQLite response cache
  data/seed_wardrobe.json  20 demo items
frontend/
  src/
    App.tsx                Shell, navigation, page transitions
    services/api.ts        REST client with offline fallbacks
    store/AppContext.tsx   Global state (wardrobe, weather, status, toasts)
    lib/                   Local engine, body geometry, motion presets, utilities
    views/                 Home, Upload (scan), Wardrobe, Studio, Planner
    components/            layout, common, home, wardrobe, upload, studio, tryon, planner
```

## Credits

Demo product photography comes from [Unsplash](https://unsplash.com) under the Unsplash License. Avatars and mannequins are original SVG illustrations.
