import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DEFAULT_CITY, STORAGE_KEYS } from '../lib/config';
import { computeStats } from '../lib/utils';
import { api, ApiError } from '../services/api';
import type {
  AppContextValue,
  ItemUpdate,
  NewWardrobeItem,
  Outfit,
  SystemStatus,
  ToastKind,
  ViewId,
  WardrobeItem,
  Weather,
} from '../types';

export interface ToastMessage {
  id: number;
  message: string;
  kind: ToastKind;
}

/** Extra context surface used by the layout (toasts) in addition to AppContextValue. */
interface InternalContext extends AppContextValue {
  toasts: ToastMessage[];
  dismissToast: (id: number) => void;
}

const AppContext = createContext<InternalContext | null>(null);

const TOAST_MS = 3200;

function readCity(): string {
  try {
    const v = window.localStorage.getItem(STORAGE_KEYS.city);
    if (v && v.trim()) return v.trim();
  } catch {
    /* ignore */
  }
  return DEFAULT_CITY;
}

function errMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [view, setViewState] = useState<ViewId>('home');
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [city, setCityState] = useState<string>(readCity);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [studioOutfit, setStudioOutfit] = useState<Outfit | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const itemsRef = useRef<WardrobeItem[]>(items);
  itemsRef.current = items;
  const toastId = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());
  const weatherReq = useRef(0);
  const cityRef = useRef(city);
  cityRef.current = city;

  /* ---------------- toasts ---------------- */
  const dismissToast = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) window.clearTimeout(t);
    timers.current.delete(id);
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      toastId.current += 1;
      const id = toastId.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
      timers.current.set(
        id,
        window.setTimeout(() => dismissToast(id), TOAST_MS),
      );
    },
    [dismissToast],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((t) => window.clearTimeout(t));
      map.clear();
    };
  }, []);

  /* ---------------- navigation ---------------- */
  const setView = useCallback((v: ViewId) => setViewState(v), []);
  const openInStudio = useCallback((o: Outfit) => {
    setStudioOutfit(o);
    setViewState('studio');
  }, []);

  /* ---------------- system status ---------------- */
  const refreshStatus = useCallback(async () => {
    const s = await api.health();
    setStatus(s);
    setBackendOnline(s.online);
  }, []);

  /* ---------------- items ---------------- */
  const refreshItems = useCallback(async () => {
    try {
      const list = await api.getWardrobe();
      setItems(list);
    } catch (err) {
      toast(errMessage(err, 'Could not load your wardrobe'), 'error');
    } finally {
      setItemsLoading(false);
    }
  }, [toast]);

  const addItems = useCallback(
    async (newItems: NewWardrobeItem[]): Promise<WardrobeItem[]> => {
      try {
        const created = await api.createItems(newItems);
        setItems((prev) => [...created, ...prev]);
        toast(created.length === 1 ? 'Added 1 item to your wardrobe' : `Added ${created.length} items to your wardrobe`, 'success');
        return created;
      } catch (err) {
        toast(errMessage(err, 'Could not save items'), 'error');
        throw err;
      }
    },
    [toast],
  );

  const updateItem = useCallback(
    async (id: string, patch: ItemUpdate) => {
      const snapshot = itemsRef.current;
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
      try {
        const saved = await api.updateItem(id, patch);
        setItems((prev) => prev.map((i) => (i.id === id ? saved : i)));
      } catch (err) {
        setItems(snapshot);
        toast(errMessage(err, 'Could not update item — change reverted'), 'error');
      }
    },
    [toast],
  );

  const toggleStatus = useCallback(
    async (id: string) => {
      const current = itemsRef.current.find((i) => i.id === id);
      if (!current) return;
      const next = current.status === 'Clean' ? 'In Laundry' : 'Clean';
      await updateItem(id, { status: next });
    },
    [updateItem],
  );

  const logWear = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const snapshot = itemsRef.current;
      const set = new Set(ids);
      const now = new Date().toISOString();
      setItems((prev) => prev.map((i) => (set.has(i.id) ? { ...i, wear_count: i.wear_count + 1, last_worn: now } : i)));
      try {
        const updated = await api.logWear(ids);
        const map = new Map(updated.map((u) => [u.id, u]));
        setItems((prev) => prev.map((i) => map.get(i.id) ?? i));
        toast(ids.length === 1 ? 'Wear logged' : `Logged ${ids.length} pieces as worn`, 'success');
      } catch (err) {
        setItems(snapshot);
        toast(errMessage(err, 'Could not log wear — change reverted'), 'error');
      }
    },
    [toast],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      const snapshot = itemsRef.current;
      setItems((prev) => prev.filter((i) => i.id !== id));
      try {
        await api.deleteItem(id);
        toast('Item removed from your wardrobe', 'info');
      } catch (err) {
        setItems(snapshot);
        toast(errMessage(err, 'Could not delete item — restored'), 'error');
      }
    },
    [toast],
  );

  /* ---------------- weather ---------------- */
  const loadWeather = useCallback(async (target: string) => {
    weatherReq.current += 1;
    const req = weatherReq.current;
    setWeatherLoading(true);
    try {
      const w = await api.getWeather(target);
      if (req === weatherReq.current) setWeather(w);
    } catch {
      /* keep previous weather; the pill shows the last known value */
    } finally {
      if (req === weatherReq.current) setWeatherLoading(false);
    }
  }, []);

  const refreshWeather = useCallback(() => loadWeather(cityRef.current), [loadWeather]);

  const setCity = useCallback((next: string) => {
    const c = next.trim();
    if (!c) return;
    setCityState(c);
    try {
      window.localStorage.setItem(STORAGE_KEYS.city, c);
    } catch {
      /* ignore */
    }
  }, []);

  /* ---------------- bootstrap: health -> items -> weather ---------------- */
  useEffect(() => {
    void (async () => {
      await refreshStatus();
      await refreshItems();
      await loadWeather(cityRef.current);
    })();
  }, [refreshStatus, refreshItems, loadWeather]);

  // changing the city refetches weather (the initial load is handled by the bootstrap above)
  const lastCity = useRef(city);
  useEffect(() => {
    if (lastCity.current === city) return;
    lastCity.current = city;
    void loadWeather(city);
  }, [city, loadWeather]);

  useEffect(() => {
    const t = window.setInterval(() => {
      void refreshStatus();
    }, 30000);
    return () => window.clearInterval(t);
  }, [refreshStatus]);

  const stats = useMemo(() => computeStats(items), [items]);

  const value = useMemo<InternalContext>(
    () => ({
      view,
      setView,
      items,
      itemsLoading,
      stats,
      refreshItems,
      addItems,
      updateItem,
      toggleStatus,
      logWear,
      deleteItem,
      city,
      setCity,
      weather,
      weatherLoading,
      refreshWeather,
      backendOnline,
      status,
      refreshStatus,
      studioOutfit,
      setStudioOutfit,
      openInStudio,
      toast,
      toasts,
      dismissToast,
    }),
    [
      view, setView, items, itemsLoading, stats, refreshItems, addItems, updateItem, toggleStatus, logWear, deleteItem,
      city, setCity, weather, weatherLoading, refreshWeather, backendOnline, status, refreshStatus, studioOutfit,
      openInStudio, toast, toasts, dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

/** Layout-only hook exposing the toast queue. */
export function useToasts(): { toasts: ToastMessage[]; dismissToast: (id: number) => void } {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useToasts must be used inside <AppProvider>');
  return { toasts: ctx.toasts, dismissToast: ctx.dismissToast };
}
