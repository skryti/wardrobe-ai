/** Base URL of the FastAPI backend. Override with VITE_API_URL in frontend/.env. */
export const API_BASE: string = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

/** Resolve a media path returned by the backend ("/uploads/x.jpg") into a loadable URL. */
export function mediaUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

export const DEFAULT_CITY = 'Gwalior';
export const STORAGE_KEYS = {
  items: 'wardrobe-ai:items:v1',
  city: 'wardrobe-ai:city',
} as const;
