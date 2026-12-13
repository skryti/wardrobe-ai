/** Base URL of the FastAPI backend. Override with VITE_API_URL in frontend/.env. */
export const API_BASE: string = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

/** Resolve a media path returned by the backend ("/uploads/x.jpg") or frontend public asset ("/items/x.jpg"). */
export function mediaUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (normalized.startsWith('/items/') || normalized.startsWith('/models/')) {
    return normalized;
  }
  return `${API_BASE}${normalized}`;
}

export const DEFAULT_CITY = 'Gwalior';
export const STORAGE_KEYS = {
  items: 'wardrobe-ai:items:v5',
  city: 'wardrobe-ai:city',
  gender: 'wardrobe-ai:gender',
} as const;
