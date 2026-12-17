import seedWardrobe from '../data/seedWardrobe.json';
import { API_BASE, STORAGE_KEYS } from '../lib/config';
import {
  analyzePurchase as localAnalyzePurchase,
  fetchOpenMeteo,
  heuristicScan,
  planTrip as localPlanTrip,
  recommendOutfit as localRecommend,
  scoreOutfit as localScore,
  unavailableWeather,
} from '../lib/localEngine';
import { downscaleImage, uid } from '../lib/utils';
import type {
  ItemUpdate,
  NewWardrobeItem,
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
  TryOnRequest,
  TryOnResult,
  WardrobeItem,
  Weather,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Thrown internally when the server cannot be reached or fails; triggers the offline fallback. */
class Unreachable extends Error {}

const TIMEOUT = { health: 3000, crud: 8000, ai: 45000, tryOn: 75000 } as const;

let online = false;

/* ------------------------------------------------------------------ */
/* Fetch helper                                                        */
/* ------------------------------------------------------------------ */

interface ReqOpts {
  method?: string;
  json?: unknown;
  form?: FormData;
  timeout: number;
}

async function request<T>(path: string, opts: ReqOpts): Promise<T> {
  const ctrl = new AbortController();
  // when the backend is known to be down, fail fast instead of making the user wait
  const timeout = online ? opts.timeout : Math.min(opts.timeout, 2500);
  const timer = window.setTimeout(() => ctrl.abort(), timeout);
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.json);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: opts.method ?? 'GET', headers, body, signal: ctrl.signal, cache: 'no-store' });
  } catch {
    online = false;
    throw new Unreachable('Backend unreachable');
  } finally {
    window.clearTimeout(timer);
  }

  if (res.status >= 500) {
    throw new Unreachable(`Server error ${res.status}`);
  }
  online = true;
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: unknown };
      if (typeof data.detail === 'string') detail = data.detail;
      else if (Array.isArray(data.detail) && data.detail[0] && typeof (data.detail[0] as { msg?: string }).msg === 'string') {
        detail = (data.detail[0] as { msg: string }).msg;
      }
    } catch {
      /* keep default message */
    }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  try {
    return (await res.json()) as T;
  } catch {
    throw new Unreachable('Invalid server response');
  }
}

/** Run the remote call; on network failure / 5xx run the offline fallback. 4xx errors propagate. */
async function withFallback<T>(remote: () => Promise<T>, local: () => Promise<T> | T): Promise<T> {
  try {
    return await remote();
  } catch (err) {
    if (err instanceof Unreachable) return local();
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Offline item store (localStorage, seeded from seedWardrobe.json)    */
/* ------------------------------------------------------------------ */

const SEED = seedWardrobe as WardrobeItem[];
let memoryItems: WardrobeItem[] | null = null;

function readLocal(): WardrobeItem[] {
  if (memoryItems) return memoryItems;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.items);
    if (raw) {
      const parsed = JSON.parse(raw) as WardrobeItem[];
      if (Array.isArray(parsed) && parsed.length) {
        memoryItems = parsed;
        return parsed;
      }
    }
  } catch {
    /* fall through to seed */
  }
  memoryItems = SEED.map((i) => ({ ...i }));
  return memoryItems;
}

function writeLocal(items: WardrobeItem[]): void {
  memoryItems = items;
  try {
    window.localStorage.setItem(STORAGE_KEYS.items, JSON.stringify(items));
  } catch {
    /* quota exceeded or storage disabled; in-memory copy still works */
  }
}

function sortNewest(items: WardrobeItem[]): WardrobeItem[] {
  return [...items].sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));
}

function localCreate(items: NewWardrobeItem[]): WardrobeItem[] {
  const now = new Date().toISOString();
  const created: WardrobeItem[] = items.map((n) => ({
    ...n,
    fit: n.fit ?? 'regular',
    gender: n.gender ?? 'unisex',
    id: uid('itm'),
    status: n.status ?? 'Clean',
    wear_count: n.wear_count ?? 0,
    last_worn: null,
    created_at: now,
  }));
  writeLocal([...created.reverse(), ...readLocal()]);
  return created.reverse();
}

function localUpdate(id: string, patch: ItemUpdate): WardrobeItem {
  const all = readLocal();
  const idx = all.findIndex((i) => i.id === id);
  if (idx < 0) throw new ApiError('Item not found', 404);
  const next = { ...all[idx], ...patch, id: all[idx].id, created_at: all[idx].created_at };
  const copy = [...all];
  copy[idx] = next;
  writeLocal(copy);
  return next;
}

function localDelete(id: string): void {
  writeLocal(readLocal().filter((i) => i.id !== id));
}

function localLogWear(ids: string[]): WardrobeItem[] {
  const now = new Date().toISOString();
  const set = new Set(ids);
  const updated: WardrobeItem[] = [];
  const next = readLocal().map((i) => {
    if (!set.has(i.id)) return i;
    const u = { ...i, wear_count: i.wear_count + 1, last_worn: now };
    updated.push(u);
    return u;
  });
  writeLocal(next);
  return updated;
}

function itemsForEngine(): WardrobeItem[] {
  return readLocal();
}

/* ------------------------------------------------------------------ */
/* Offline status                                                      */
/* ------------------------------------------------------------------ */

function offlineStatus(): SystemStatus {
  const e = (method: string, path: string, description: string) => ({ method, path, ok: false, latency_ms: null, description });
  const tool = (name: string, signature: string, description: string) => ({ name, signature, description });
  return {
    online: false,
    api_version: 'offline',
    gemini_configured: false,
    weather_configured: false,
    model: 'rules engine (offline)',
    endpoints: [
      e('GET', '/api/health', 'Service health and configuration'),
      e('GET', '/api/wardrobe', 'List and search wardrobe items'),
      e('POST', '/api/wardrobe', 'Create a wardrobe item'),
      e('POST', '/api/scan', 'Single-item AI clothing scanner'),
      e('POST', '/api/scan-full-outfit', 'Full-body outfit piece detector'),
      e('POST', '/api/recommend', 'AI outfit generator'),
      e('POST', '/api/score', 'Rate an outfit'),
      e('POST', '/api/try-on', 'Photorealistic Gemini virtual try-on'),
      e('GET', '/api/weather', 'Current weather for a city'),
      e('POST', '/api/plan/trip', 'Trip and event packing capsule'),
      e('POST', '/api/shopping-helper', 'Duplicate and compatibility check'),
    ],
    mcp: {
      server: 'wardrobe_mcp_server.py',
      status: 'unavailable',
      transport: 'stdio (mcp dev) · streamable-http at /mcp',
      tools: [
        tool('search_wardrobe', 'search_wardrobe(category, occasion, color, clean_only)', 'Search the closet by category, occasion or color.'),
        tool('get_city_weather', 'get_city_weather(city)', 'Current weather for a city.'),
        tool('log_worn_outfit', 'log_worn_outfit(item_ids)', 'Record that a set of items was worn today.'),
        tool('find_similar_items', 'find_similar_items(description, color)', 'Find closet items similar to a description.'),
        tool('check_duplicates', 'check_duplicates(name, category, color)', 'Check whether a purchase duplicates something you own.'),
        tool('suggest_outfit', 'suggest_outfit(occasion, mood, city)', 'Suggest an outfit from clean items for an occasion.'),
      ],
      resources: [{ uri: 'wardrobe://inventory-summary', description: 'Summary of closet counts, most worn items and laundry list.' }],
    },
    db: { path: 'Browser localStorage (offline demo)', items: readLocal().length },
  };
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

async function getWeatherImpl(city: string): Promise<Weather> {
  try {
    const w = await request<Weather>(`/api/weather?city=${encodeURIComponent(city)}&_=${Date.now()}`, {
      timeout: TIMEOUT.crud,
    });
    if (w.is_live && w.temp_c !== null) return w;
    // Backend could not fetch live weather (e.g. cloud IP rate-limited); try browser-direct Open-Meteo.
    const direct = await fetchOpenMeteo(city);
    return direct ?? w;
  } catch (err) {
    if (err instanceof Unreachable) {
      return (await fetchOpenMeteo(city)) ?? unavailableWeather(city, 'Backend unreachable and live weather lookup failed');
    }
    throw err;
  }
}

export const api = {
  async health(): Promise<SystemStatus> {
    try {
      const status = await request<SystemStatus>('/api/health', { timeout: TIMEOUT.health });
      online = true;
      return { ...status, online: true };
    } catch {
      online = false;
      return offlineStatus();
    }
  },

  isOnline(): boolean {
    return online;
  },

  async getWardrobe(): Promise<WardrobeItem[]> {
    return withFallback(
      async () => {
        const items = await request<WardrobeItem[]>('/api/wardrobe', { timeout: TIMEOUT.crud });
        writeLocal(items);
        return items;
      },
      () => sortNewest(readLocal()),
    );
  },

  async createItems(items: NewWardrobeItem[]): Promise<WardrobeItem[]> {
    if (!items.length) return [];
    return withFallback(
      async () => {
        const created = await request<WardrobeItem[]>('/api/wardrobe/bulk', { method: 'POST', json: { items }, timeout: TIMEOUT.crud });
        writeLocal([...created, ...readLocal()]);
        return created;
      },
      () => localCreate(items),
    );
  },

  async updateItem(id: string, patch: ItemUpdate): Promise<WardrobeItem> {
    return withFallback(
      async () => {
        const updated = await request<WardrobeItem>(`/api/wardrobe/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch, timeout: TIMEOUT.crud });
        writeLocal(readLocal().map((i) => (i.id === id ? updated : i)));
        return updated;
      },
      () => localUpdate(id, patch),
    );
  },

  async deleteItem(id: string): Promise<void> {
    await withFallback(
      async () => {
        await request<void>(`/api/wardrobe/${encodeURIComponent(id)}`, { method: 'DELETE', timeout: TIMEOUT.crud });
        localDelete(id);
      },
      () => localDelete(id),
    );
  },

  async logWear(ids: string[]): Promise<WardrobeItem[]> {
    if (!ids.length) return [];
    return withFallback(
      async () => {
        const updated = await request<WardrobeItem[]>('/api/wardrobe/log-wear', { method: 'POST', json: { item_ids: ids }, timeout: TIMEOUT.crud });
        const map = new Map(updated.map((u) => [u.id, u]));
        writeLocal(readLocal().map((i) => map.get(i.id) ?? i));
        return updated;
      },
      () => localLogWear(ids),
    );
  },

  getWeather: getWeatherImpl,

  async scan(file: File, mode: ScanMode): Promise<ScanResult> {
    return withFallback(
      async () => {
        const form = new FormData();
        const blob = await downscaleImage(file, 1024).catch(() => file);
        form.append('file', blob, file.name);
        if (mode === 'outfit') {
          return request<ScanResult>('/api/scan-full-outfit', { method: 'POST', form, timeout: TIMEOUT.ai });
        }
        form.append('mode', mode);
        return request<ScanResult>('/api/scan', { method: 'POST', form, timeout: TIMEOUT.ai });
      },
      () => heuristicScan(file, mode),
    );
  },

  async recommend(req: RecommendRequest): Promise<Outfit> {
    return withFallback(
      () => request<Outfit>('/api/recommend', { method: 'POST', json: req, timeout: TIMEOUT.ai }),
      async () => {
        const weather = req.adapt_weather ? await getWeatherImpl(req.city) : null;
        return localRecommend(itemsForEngine(), req, weather);
      },
    );
  },

  async score(req: ScoreRequest): Promise<OutfitRating> {
    return withFallback(
      () => request<OutfitRating>('/api/score', { method: 'POST', json: req, timeout: TIMEOUT.ai }),
      async () => {
        const all = itemsForEngine();
        const genderPool = req.gender ? all.filter((i) => i.gender === req.gender || i.gender === 'unisex') : all;
        const byId = new Map(all.map((i) => [i.id, i]));
        const selected = req.item_ids.map((id) => byId.get(id)).filter((x): x is WardrobeItem => !!x);
        const weather = req.city ? await getWeatherImpl(req.city) : null;
        return localScore(selected, req.occasion ?? null, weather, genderPool.length ? genderPool : all, {
          bodyShape: req.body_shape,
          heightCm: req.height_cm,
          waistIn: req.waist_in,
          fit: req.fit,
        });
      },
    );
  },

  async tryOn(req: TryOnRequest): Promise<TryOnResult> {
    return withFallback(
      async () => {
        const form = new FormData();
        form.append('item_ids', JSON.stringify(req.item_ids));
        form.append('fit', req.fit);
        if (req.body_shape) form.append('body_shape', req.body_shape);
        if (req.body_label) form.append('body_label', req.body_label);
        if (req.height_cm != null) form.append('height_cm', String(req.height_cm));
        if (req.waist_in != null) form.append('waist_in', String(req.waist_in));
        if (req.model_photo_url) form.append('model_photo_url', req.model_photo_url);

        let photoBlob: Blob | null = req.photo ?? null;
        if (!photoBlob && req.model_photo_url && req.model_photo_url.startsWith('/')) {
          try {
            const resp = await fetch(req.model_photo_url);
            if (resp.ok) photoBlob = await resp.blob();
          } catch {
            // Backend will read from frontend/public directly if browser fetch is skipped.
          }
        }
        if (photoBlob) form.append('photo', photoBlob, 'model.jpg');
        return request<TryOnResult>('/api/try-on', { method: 'POST', form, timeout: TIMEOUT.tryOn });
      },
      () => ({
        image_url: null,
        method: 'local' as const,
        message: 'Backend offline — showing the real model & editorial product lookbook.',
      }),
    );
  },

  async planTrip(req: TripRequest): Promise<PackingPlan> {
    return withFallback(
      () => request<PackingPlan>('/api/plan/trip', { method: 'POST', json: req, timeout: TIMEOUT.ai }),
      async () => localPlanTrip(itemsForEngine(), req, await getWeatherImpl(req.city)),
    );
  },

  async analyzePurchase(file: File): Promise<ShoppingAnalysis> {
    return withFallback(
      async () => {
        const form = new FormData();
        const blob = await downscaleImage(file, 1024).catch(() => file);
        form.append('file', blob, file.name);
        return request<ShoppingAnalysis>('/api/shopping-helper', { method: 'POST', form, timeout: TIMEOUT.ai });
      },
      async () => {
        const scan = await heuristicScan(file, 'single');
        return localAnalyzePurchase(scan.items[0], itemsForEngine(), scan.image_url);
      },
    );
  },
};
