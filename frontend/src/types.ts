// Shared domain types for Wardrobe AI.
// These mirror backend/models.py exactly (snake_case field names are intentional).

export type Category = 'Tops' | 'Bottoms' | 'Footwear' | 'Accessories';
export const CATEGORIES: Category[] = ['Tops', 'Bottoms', 'Footwear', 'Accessories'];

export type ItemStatus = 'Clean' | 'In Laundry';

export type Season = 'All-Season' | 'Summer' | 'Winter' | 'Monsoon' | 'Spring/Autumn';
export const SEASONS: Season[] = ['All-Season', 'Summer', 'Winter', 'Monsoon', 'Spring/Autumn'];

export type Occasion =
  | 'College / Everyday'
  | 'Smart Casual'
  | 'Party / Night Out'
  | 'Formal / Presentation'
  | 'Ethnic / Festive';
export const OCCASIONS: Occasion[] = [
  'College / Everyday',
  'Smart Casual',
  'Party / Night Out',
  'Formal / Presentation',
  'Ethnic / Festive',
];

export type Mood = 'Minimal & Clean' | 'Streetwear' | 'Bold' | 'Cozy' | 'Sharp';
export const MOODS: Mood[] = ['Minimal & Clean', 'Streetwear', 'Bold', 'Cozy', 'Sharp'];

export type Formality = 'Casual' | 'Smart Casual' | 'Formal' | 'Athleisure' | 'Festive';
export const FORMALITIES: Formality[] = ['Casual', 'Smart Casual', 'Formal', 'Athleisure', 'Festive'];

export type Gender = 'women' | 'men' | 'unisex';
export type StyleGender = 'women' | 'men';
export const GENDERS: Gender[] = ['women', 'men', 'unisex'];

export type Fit = 'fitted' | 'regular' | 'oversized' | 'extra-oversized';
export const FITS: Fit[] = ['fitted', 'regular', 'oversized', 'extra-oversized'];
export const FIT_LABELS: Record<Fit, string> = {
  fitted: 'Fitted',
  regular: 'Mid-Size',
  oversized: 'Oversized',
  'extra-oversized': 'Extra Oversized',
};

/** Common garment types per category (free text is allowed, these drive icons & try-on shapes). */
export const ITEM_TYPES: Record<Category, string[]> = {
  Tops: ['T-Shirt', 'Shirt', 'Blouse', 'Knit Top', 'Cami', 'Polo', 'Overshirt', 'Sweatshirt', 'Hoodie', 'Sweater', 'Jacket', 'Blazer', 'Coat', 'Kurta', 'Kurti', 'Top', 'Dress'],
  Bottoms: ['Jeans', 'Trousers', 'Chinos', 'Cargo Pants', 'Palazzo', 'Skirt', 'Shorts', 'Joggers'],
  Footwear: ['Sneakers', 'Boots', 'Loafers', 'Heels', 'Juttis', 'Sandals', 'Formal Shoes'],
  Accessories: ['Watch', 'Tie', 'Necklace', 'Earrings', 'Tote Bag', 'Crossbody Bag', 'Bag', 'Dupatta', 'Sunglasses', 'Glasses', 'Belt', 'Cap', 'Scarf', 'Jewellery'],
};

/** Tops whose type is one of these are treated as an outer layer (jacket slot) by the stylist. */
export const OUTERWEAR_TYPES = ['Jacket', 'Blazer', 'Coat', 'Hoodie', 'Overshirt', 'Sweater', 'Sweatshirt'];

export interface WardrobeItem {
  id: string;
  name: string;
  category: Category;
  type: string;
  color: string; // human color name, e.g. "Olive Plaid"
  color_hex: string; // "#RRGGBB"
  season: Season;
  occasion: Occasion; // primary occasion
  formality: Formality;
  warmth: number; // 0 (accessory / none) .. 5 (heavy layer)
  fit: Fit;
  gender: Gender;
  status: ItemStatus;
  wear_count: number;
  image_url: string; // absolute URL, "/uploads/..." path, or data: URL (offline mode)
  last_worn: string | null; // ISO timestamp
  created_at: string; // ISO timestamp
}

export type NewWardrobeItem = Omit<WardrobeItem, 'id' | 'wear_count' | 'last_worn' | 'created_at' | 'status' | 'fit' | 'gender'> & {
  status?: ItemStatus;
  wear_count?: number;
  fit?: Fit;
  gender?: Gender;
};

export type ItemUpdate = Partial<Omit<WardrobeItem, 'id' | 'created_at'>>;

export interface WardrobeStats {
  total: number;
  clean: number;
  in_laundry: number;
  most_worn: WardrobeItem | null;
  by_category: Record<Category, number>;
}

export type WeatherIcon = 'clear' | 'clouds' | 'rain' | 'drizzle' | 'storm' | 'snow' | 'mist';

export interface Weather {
  city: string;
  country: string | null;
  temp_c: number | null;
  feels_like_c: number | null;
  condition: string; // short, e.g. "Clear" or "Unavailable"
  description: string; // longer, e.g. "clear sky"
  humidity: number | null;
  wind_kph: number | null;
  is_rainy: boolean;
  is_live: boolean;
  is_day?: boolean | null;
  icon: WeatherIcon;
  source: 'openweathermap' | 'open-meteo' | 'unavailable';
  error?: string | null;
}

export type ScanMode = 'auto' | 'single' | 'outfit';

export interface DetectedItem {
  temp_id: string;
  name: string;
  category: Category;
  type: string;
  color: string;
  color_hex: string;
  formality: Formality;
  season: Season;
  occasion: Occasion;
  warmth: number;
  fit: Fit;
  gender: Gender;
  confidence: number; // 0..1
  bbox: [number, number, number, number] | null; // normalized [x, y, w, h] in 0..1
  image_url: string | null; // cropped thumbnail of this item (or the full photo)
}

export interface ScanResult {
  mode: 'single' | 'outfit'; // resolved mode (auto is resolved to one of these)
  items: DetectedItem[];
  image_url: string | null; // the stored, resized source photo
  source: 'gemini' | 'fallback';
  notes: string;
}

export interface ColorHarmony {
  scheme: string; // e.g. "Neutral Monochrome", "Complementary", "Analogous Earth Tones"
  score: number; // 0..10
  palette: { name: string; hex: string }[];
  notes: string;
}

export interface RatingBreakdown {
  label: string; // "Color Harmony" | "Occasion Fit" | "Weather Fit" | "Silhouette Balance"
  score: number; // 0..10
}

export interface OutfitRating {
  score: number; // 0..10, one decimal
  harmony: ColorHarmony;
  breakdown: RatingBreakdown[];
  advice: string; // one sentence
}

export interface Outfit {
  id: string;
  title: string; // e.g. "Crisp Campus Minimal"
  occasion: Occasion;
  mood: Mood;
  top: WardrobeItem | null;
  outerwear: WardrobeItem | null;
  bottom: WardrobeItem | null;
  footwear: WardrobeItem | null;
  accessories: WardrobeItem[];
  rationale: string;
  rating: OutfitRating;
  weather: Weather | null;
  source: 'gemini' | 'rules' | 'local';
}

export interface RecommendRequest {
  occasion: Occasion;
  mood: Mood;
  adapt_weather: boolean;
  city: string;
  variant?: number; // bump to get a different suggestion (part of the cache key)
  gender?: StyleGender;
  body_shape?: BodyShape;
  height_cm?: number;
  waist_in?: number;
  fit?: Fit;
}

export interface ScoreRequest {
  item_ids: string[];
  occasion?: Occasion;
  city?: string;
  gender?: StyleGender;
  body_shape?: BodyShape;
  height_cm?: number;
  waist_in?: number;
  fit?: Fit;
}

export type BodyShape =
  | 'petite'
  | 'slim'
  | 'athletic'
  | 'hourglass'
  | 'broad'
  | 'rectangle'
  | 'inverted-triangle'
  | 'pear';

export interface BodyParams {
  shape: BodyShape;
  height_cm: number; // 150..195
  waist_in: number; // 24..42
  skin_tone: string; // hex
}

export interface TryOnRequest {
  item_ids: string[];
  fit: Fit;
  body_shape?: BodyShape;
  body_label?: string;
  height_cm?: number;
  waist_in?: number;
  model_photo_url?: string;
  photo?: File | Blob | null;
}

export interface TryOnResult {
  image_url: string | null; // generated photorealistic try-on photo; null => show real model + product lookbook
  method: 'gemini' | 'pollinations' | 'composite' | 'local';
  message: string;
  stylist_critique?: string | null;
  debug_reason?: string | null;
}

export interface TripRequest {
  description: string; // e.g. "3-day college tech fest"
  city: string;
  days: number; // 1..10
}

export interface PackingOutfit {
  day: number;
  label: string; // e.g. "Day 1 · Opening Keynote"
  item_ids: string[];
  note: string;
}

export interface PackingPlan {
  title: string;
  summary: string;
  items: WardrobeItem[]; // the capsule (5-8 pieces), clean items only
  outfits: PackingOutfit[]; // >= 3 combinations built only from `items`
  weather: Weather | null;
  tips: string[];
  source: 'gemini' | 'rules' | 'local';
}

export interface ShoppingPair {
  item: WardrobeItem;
  reason: string;
}

export interface ShoppingAnalysis {
  detected: DetectedItem;
  duplicate_alert: {
    is_duplicate: boolean;
    message: string; // e.g. "You already own 2 black crew-neck tees"
    similar_items: WardrobeItem[];
  };
  compatibility: {
    score: number; // 0..100
    pairs: ShoppingPair[]; // exact bottoms / shoes / accessories from the closet that pair well
    summary: string;
  };
  verdict: 'Buy' | 'Consider' | 'Skip';
  verdict_reason: string;
  image_url: string | null;
  source: 'gemini' | 'rules' | 'local';
}

export interface EndpointHealth {
  method: string;
  path: string;
  ok: boolean;
  latency_ms: number | null;
  description: string;
}

export interface McpToolInfo {
  name: string;
  signature: string; // e.g. "search_wardrobe(category, occasion, color, clean_only)"
  description: string;
}

export interface SystemStatus {
  online: boolean; // false => frontend is running on offline demo fallbacks
  api_version: string;
  gemini_configured: boolean;
  weather_configured: boolean;
  model: string;
  endpoints: EndpointHealth[];
  mcp: {
    server: string; // "wardrobe_mcp_server.py"
    status: 'active' | 'unavailable';
    transport: string; // e.g. "stdio (mcp dev) · streamable-http at /mcp"
    tools: McpToolInfo[];
    resources: { uri: string; description: string }[];
  };
  db: { path: string; items: number };
}

export type ViewId = 'home' | 'upload' | 'wardrobe' | 'studio' | 'planner' | 'shopping';

export type ToastKind = 'success' | 'info' | 'error';

export interface AppContextValue {
  // navigation
  view: ViewId;
  setView: (v: ViewId) => void;

  // wardrobe (optimistic updates; persisted to backend, or to localStorage when offline)
  items: WardrobeItem[];
  itemsLoading: boolean;
  stats: WardrobeStats;
  refreshItems: () => Promise<void>;
  addItems: (items: NewWardrobeItem[]) => Promise<WardrobeItem[]>;
  updateItem: (id: string, patch: ItemUpdate) => Promise<void>;
  toggleStatus: (id: string) => Promise<void>;
  logWear: (ids: string[]) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;

  // weather
  city: string;
  setCity: (city: string) => void;
  weather: Weather | null;
  weatherLoading: boolean;
  refreshWeather: () => Promise<void>;

  // system
  backendOnline: boolean;
  status: SystemStatus | null;
  refreshStatus: () => Promise<void>;

  // cross-view handoff into the Try-On Studio
  studioOutfit: Outfit | null;
  setStudioOutfit: (o: Outfit | null) => void;
  openInStudio: (o: Outfit) => void; // sets studioOutfit and navigates to 'studio'

  // feedback
  toast: (message: string, kind?: ToastKind) => void;
}
