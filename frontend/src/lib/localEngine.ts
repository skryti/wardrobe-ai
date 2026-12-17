// Offline rule engine for Wardrobe AI.
// TypeScript port (in spirit) of backend/services/stylist.py + similarity.py so every
// feature keeps working when the API is unreachable.
import type {
  BodyShape,
  Category,
  ColorHarmony,
  DetectedItem,
  Fit,
  Formality,
  Mood,
  Occasion,
  Outfit,
  OutfitRating,
  PackingOutfit,
  PackingPlan,
  RatingBreakdown,
  RecommendRequest,
  ScanMode,
  ScanResult,
  Season,
  ShoppingAnalysis,
  ShoppingPair,
  StyleGender,
  TripRequest,
  Weather,
  WeatherIcon,
  WardrobeItem,
} from '../types';
import { clamp, hexToHsl, isOuterwear, uid } from './utils';

/* ------------------------------------------------------------------ */
/* Color helpers (mirror similarity.py)                                */
/* ------------------------------------------------------------------ */

export const NAMED_COLORS: Record<string, string> = {
  Black: '#111111',
  Charcoal: '#2B2D31',
  Grey: '#9CA3AF',
  'Light Grey': '#D1D5DB',
  White: '#F7F7F5',
  Ivory: '#F2EFE6',
  Beige: '#D8C8A8',
  Khaki: '#C2A878',
  Tan: '#B07A45',
  Camel: '#C19A6B',
  Brown: '#6F4425',
  Rust: '#B5532F',
  Burgundy: '#6D1F2F',
  Red: '#C62828',
  Pink: '#E8A0B4',
  Blush: '#E9C9C3',
  Orange: '#E07B39',
  Mustard: '#C9A227',
  Yellow: '#F2D24B',
  Gold: '#C9A24A',
  Olive: '#556B2F',
  Sage: '#9CAF88',
  Green: '#2E7D4F',
  Teal: '#1F7A7A',
  'Light Blue': '#8AA6C8',
  Blue: '#3B5B85',
  Indigo: '#2E3A59',
  Navy: '#1F2A44',
  Lavender: '#B8A9D9',
  Purple: '#5B3A8C',
  Silver: '#C0C4CC',
};

const NEUTRAL_NAMES = new Set([
  'Black', 'Charcoal', 'Grey', 'Light Grey', 'White', 'Ivory', 'Beige', 'Khaki', 'Tan', 'Camel', 'Brown', 'Navy', 'Silver',
]);

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  if (h.length !== 6) return [156, 163, 175];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Perceptually weighted "redmean" RGB distance (~0..765). */
function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

function colorSimilarity(a: string, b: string): number {
  return Math.max(0, 1 - colorDistance(a, b) / 400);
}

export function nearestColorName(hex: string): string {
  let best = 'Grey';
  let bestD = Infinity;
  for (const [name, h] of Object.entries(NAMED_COLORS)) {
    const d = colorDistance(hex, h);
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

function isNeutralHex(hex: string): boolean {
  const { s } = hexToHsl(hex);
  return NEUTRAL_NAMES.has(nearestColorName(hex)) || s < 0.14;
}

function hueDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function lc(s: string): string {
  return s.toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Occasion / mood / weather semantics                                 */
/* ------------------------------------------------------------------ */

const OCC_FORMALITY: Record<Occasion, { primary: Formality[]; secondary: Formality[] }> = {
  'College / Everyday': { primary: ['Casual', 'Athleisure'], secondary: ['Smart Casual'] },
  'Smart Casual': { primary: ['Smart Casual'], secondary: ['Casual', 'Formal'] },
  'Party / Night Out': { primary: ['Smart Casual', 'Festive'], secondary: ['Casual'] },
  'Formal / Presentation': { primary: ['Formal'], secondary: ['Smart Casual'] },
  'Ethnic / Festive': { primary: ['Festive'], secondary: ['Formal', 'Smart Casual'] },
};

function formalityFit(f: Formality, occasion: Occasion): number {
  const rule = OCC_FORMALITY[occasion];
  if (rule.primary.includes(f)) return 1;
  if (rule.secondary.includes(f)) return 0.65;
  return 0.25;
}

function isClean(i: WardrobeItem): boolean {
  return i.status === 'Clean';
}

function isFestive(i: WardrobeItem): boolean {
  const txt = `${i.type} ${i.name}`.toLowerCase();
  return i.formality === 'Festive' || /(kurta|kurti|palazzo|dupatta|jutti|banarasi|chanderi|ethnic|traditional)/.test(txt);
}

function filterGender(items: WardrobeItem[], gender?: StyleGender): WardrobeItem[] {
  if (!gender) return items;
  const matched = items.filter((i) => i.gender === gender || i.gender === 'unisex');
  return matched.length ? matched : items;
}

interface Ctx {
  occasion: Occasion;
  mood: Mood;
  weather: Weather | null;
  variant: number;
}

function darkness(hex: string): number {
  return 1 - hexToHsl(hex).l;
}

function pairClash(a: WardrobeItem, b: WardrobeItem): number {
  if (isNeutralHex(a.color_hex) || isNeutralHex(b.color_hex)) return 0;
  const ha = hexToHsl(a.color_hex).h;
  const hb = hexToHsl(b.color_hex).h;
  const d = hueDiff(ha, hb);
  if (d >= 150 || d <= 35) return 0;
  return -1.8;
}

function liveWeather(w: Weather | null): (Weather & { temp_c: number }) | null {
  if (!w || !w.is_live || w.temp_c === null) return null;
  return w as Weather & { temp_c: number };
}

function itemScore(item: WardrobeItem, ctx: Ctx, chosen: WardrobeItem[]): number {
  const { occasion, mood, variant } = ctx;
  const weather = liveWeather(ctx.weather);
  let s = 0;
  s += formalityFit(item.formality, occasion) * 3;
  if (item.occasion === occasion) s += 2;
  if (occasion === 'Ethnic / Festive') {
    if (isFestive(item)) s += 7.5;
    else if (item.category !== 'Accessories') s -= 4.0;
  } else if (isFestive(item)) {
    s -= 4.2;
  }
  const { s: sat, l } = hexToHsl(item.color_hex);
  const neutral = isNeutralHex(item.color_hex);
  const t = item.type;

  switch (mood) {
    case 'Minimal & Clean':
      s += neutral ? 1.5 : -1;
      if (item.formality === 'Athleisure') s -= 0.5;
      break;
    case 'Streetwear':
      if (item.formality === 'Casual' || item.formality === 'Athleisure') s += 1.5;
      if (['Hoodie', 'Cargo Pants', 'Joggers', 'Sneakers', 'Jacket', 'Sweatshirt'].includes(t)) s += 1.5;
      if (item.formality === 'Formal') s -= 1.8;
      break;
    case 'Bold':
      if (!neutral && sat > 0.3) s += 2.5;
      if (['Jacket', 'Overshirt'].includes(t)) s += 0.6;
      break;
    case 'Cozy':
      if (item.category !== 'Accessories') s += Math.min(item.warmth, 4) * 0.5;
      if (['Sweatshirt', 'Sweater', 'Hoodie', 'Overshirt', 'Boots'].includes(t)) s += 1;
      break;
    case 'Sharp':
      if (item.formality === 'Formal') s += 1.6;
      if (item.formality === 'Smart Casual') s += 1;
      if (l < 0.3) s += 1;
      if (['Hoodie', 'Joggers', 'Sweatshirt'].includes(t)) s -= 1.8;
      break;
  }

  if (weather) {
    const temp = weather.temp_c;
    if (temp >= 26 && item.warmth >= 3) s -= 3.5;
    else if (temp >= 22 && item.warmth >= 4) s -= 2;
    if (temp <= 16 && item.warmth >= 2 && item.category !== 'Accessories') s += 1.5;
    if (temp <= 16 && item.category === 'Tops' && item.warmth <= 1 && !isOuterwear(item)) s -= 0.4;
    if (weather.is_rainy) {
      if (item.category === 'Footwear') {
        if (item.name.toLowerCase().includes('suede')) s -= 2.8;
        s += t === 'Boots' ? 2.2 : l > 0.75 ? -1.5 : 0;
      }
      if (item.category === 'Bottoms') s += darkness(item.color_hex) > 0.6 ? 1 : -0.8;
    }
  }

  for (const c of chosen) {
    s += pairClash(item, c);
    if (c.category === item.category && colorDistance(c.color_hex, item.color_hex) < 40 && !isNeutralHex(item.color_hex)) s -= 1;
  }

  // deterministic variety: variant 0 only breaks ties, higher variants shuffle meaningfully
  const jitter = (hash(`${item.id}:${variant}`) % 1000) / 1000;
  s += jitter * (variant > 0 ? 3.2 : 0.3);
  return s;
}

function best(cands: WardrobeItem[], ctx: Ctx, chosen: WardrobeItem[]): WardrobeItem | null {
  let top: WardrobeItem | null = null;
  let topScore = -Infinity;
  for (const c of cands) {
    const sc = itemScore(c, ctx, chosen);
    if (sc > topScore) {
      topScore = sc;
      top = c;
    }
  }
  return top;
}

const HEAVY_OUTER = ['Coat', 'Jacket', 'Blazer', 'Overshirt'];
const LAYER_TOPS = ['Hoodie', 'Sweatshirt', 'Sweater'];

function pickOutfitItems(items: WardrobeItem[], ctx: Ctx) {
  const clean = items.filter(isClean);
  const tops = clean.filter((i) => i.category === 'Tops');
  const bottoms = clean.filter((i) => i.category === 'Bottoms');
  const shoes = clean.filter((i) => i.category === 'Footwear');
  const accs = clean.filter((i) => i.category === 'Accessories');
  const live = liveWeather(ctx.weather);
  const temp = live?.temp_c ?? null;
  const warm = temp !== null && temp >= 26;
  const cold = temp !== null && temp <= 16;
  const rainy = !!live?.is_rainy;

  let topPool = tops.filter((i) => !HEAVY_OUTER.includes(i.type));
  if (warm) topPool = topPool.filter((i) => i.warmth < 3);
  if (topPool.length === 0) topPool = tops.filter((i) => !warm || i.warmth < 3);
  if (topPool.length === 0) topPool = tops;
  let bottomPool = bottoms;
  let shoePool = shoes;
  if (ctx.occasion === 'Ethnic / Festive') {
    const fTops = topPool.filter(isFestive);
    if (fTops.length) topPool = fTops;
    const fBottoms = bottomPool.filter(isFestive);
    if (fBottoms.length) bottomPool = fBottoms;
    const fShoes = shoePool.filter(isFestive);
    if (fShoes.length) shoePool = fShoes;
  }
  const top = best(topPool, ctx, []);
  const bottom = best(bottomPool, ctx, top ? [top] : []);
  const base = [top, bottom].filter((x): x is WardrobeItem => !!x);
  const footwear = best(shoePool, ctx, base);

  const wantOuter =
    cold ||
    (rainy && (temp ?? 20) <= 24) ||
    (temp === null && ctx.mood === 'Cozy') ||
    (ctx.mood === 'Sharp' && ctx.occasion === 'Formal / Presentation' && !warm) ||
    (!warm && ctx.mood === 'Streetwear' && (hash(`o${ctx.variant}`) % 2 === 0));
  let outerwear: WardrobeItem | null = null;
  if (wantOuter) {
    let pool = tops.filter(
      (i) =>
        i.id !== top?.id &&
        (HEAVY_OUTER.includes(i.type) || (LAYER_TOPS.includes(i.type) && (top?.warmth ?? 1) <= 1)),
    );
    if (warm) pool = pool.filter((i) => i.warmth < 3);
    if (cold) {
      const warmer = pool.filter((i) => i.warmth >= 3);
      if (warmer.length) pool = warmer;
    }
    outerwear = best(pool, ctx, base);
  }

  const chosen = [...base, ...(footwear ? [footwear] : []), ...(outerwear ? [outerwear] : [])];
  const targetAcc = ['Formal / Presentation', 'Smart Casual', 'Party / Night Out'].includes(ctx.occasion) ? 3 : 2;
  const accessories: WardrobeItem[] = [];
  const usedTypes = new Set<string>();
  const accScored = accs
    .map((a) => {
      let sc = itemScore(a, ctx, chosen);
      const ty = a.type;
      if (ty === 'Sunglasses') {
        if (rainy) sc -= 4;
        else if (live && live.icon === 'clear' && live.temp_c >= 20) sc += 2.2;
      }
      if (ty === 'Watch' && (ctx.occasion === 'Formal / Presentation' || ctx.occasion === 'Smart Casual')) sc += 1.5;
      if (ty === 'Belt' && bottom && ['Trousers', 'Chinos', 'Jeans'].includes(bottom.type)) sc += ctx.occasion === 'College / Everyday' ? 0.3 : 1.6;
      if (ty === 'Bag' && ctx.occasion === 'College / Everyday') sc += 1.5;
      return { a, sc };
    })
    .sort((x, y) => y.sc - x.sc);
  for (const { a } of accScored) {
    if (accessories.length >= targetAcc) break;
    if (usedTypes.has(a.type)) continue;
    usedTypes.add(a.type);
    accessories.push(a);
  }

  return { top, outerwear, bottom, footwear, accessories };
}

const MOOD_ADJ: Record<Mood, string[]> = {
  'Minimal & Clean': ['Crisp', 'Quiet', 'Clean-Line', 'Pared-Back'],
  Streetwear: ['Street-Ready', 'Off-Duty', 'Urban', 'Relaxed'],
  Bold: ['Statement', 'Confident', 'Vivid', 'Standout'],
  Cozy: ['Soft-Layer', 'Cozy', 'Warm-Toned', 'Easygoing'],
  Sharp: ['Tailored', 'Sharp', 'Polished', 'Executive'],
};
const OCC_NOUN: Record<Occasion, string[]> = {
  'College / Everyday': ['Campus Look', 'Everyday Edit', 'Campus Minimal'],
  'Smart Casual': ['Smart Casual Edit', 'Weekday Polish', 'Brunch Look'],
  'Party / Night Out': ['Night Out', 'Evening Edit', 'After-Hours Look'],
  'Formal / Presentation': ['Presentation Look', 'Boardroom Edit', 'Formal Ensemble'],
  'Ethnic / Festive': ['Festive Edit', 'Celebration Look', 'Festive Ensemble'],
};
const MOOD_PHRASE: Record<Mood, string> = {
  'Minimal & Clean': 'a clean, low-noise palette',
  Streetwear: 'a relaxed streetwear attitude',
  Bold: 'a confident, colour-forward feel',
  Cozy: 'soft, layered comfort',
  Sharp: 'a sharp, put-together line',
};

function weatherPhrase(w: Weather | null): string {
  const live = liveWeather(w);
  if (!live) return '';
  const t = Math.round(live.temp_c);
  if (live.is_rainy) return `With rain in ${live.city} at ${t}°C, darker bottoms and sturdier shoes keep you comfortable.`;
  if (live.temp_c >= 26) return `At ${t}°C in ${live.city}, breathable light layers keep things cool.`;
  if (live.temp_c <= 16) return `At ${t}°C in ${live.city}, an extra layer keeps you warm.`;
  return `${t}°C and ${live.condition.toLowerCase()} in ${live.city} is easy dressing weather.`;
}

export function recommendOutfit(items: WardrobeItem[], req: RecommendRequest, weather: Weather | null): Outfit {
  const scoped = filterGender(items, req.gender);
  const w = req.adapt_weather ? liveWeather(weather) : null;
  const ctx: Ctx = { occasion: req.occasion, mood: req.mood, weather: w, variant: req.variant ?? 0 };
  const pick = pickOutfitItems(scoped, ctx);
  const selected = [pick.top, pick.outerwear, pick.bottom, pick.footwear, ...pick.accessories].filter(
    (x): x is WardrobeItem => !!x,
  );
  const rating = scoreOutfit(selected, req.occasion, w, scoped);

  const seed = hash(`${req.occasion}|${req.mood}|${ctx.variant}|${selected.map((s) => s.id).join(',')}`);
  const adj = MOOD_ADJ[req.mood][seed % MOOD_ADJ[req.mood].length];
  const noun = OCC_NOUN[req.occasion][(seed >> 3) % OCC_NOUN[req.occasion].length];

  let rationale: string;
  if (!pick.top && !pick.bottom) {
    rationale = 'Not enough clean pieces are available right now — move something out of laundry to unlock a full look.';
  } else {
    const core = [pick.top?.name, pick.bottom?.name].filter(Boolean).join(' with ');
    const shoes = pick.footwear ? ` finished with ${pick.footwear.name}` : '';
    const outer = pick.outerwear ? `, layered under your ${pick.outerwear.name}` : '';
    rationale = `${core}${outer}${shoes} delivers ${MOOD_PHRASE[req.mood]} that suits ${req.occasion.toLowerCase()}. ${weatherPhrase(w)}`.trim();
  }

  return {
    id: `out-${seed.toString(16)}`,
    title: `${adj} ${noun}`,
    occasion: req.occasion,
    mood: req.mood,
    top: pick.top,
    outerwear: pick.outerwear,
    bottom: pick.bottom,
    footwear: pick.footwear,
    accessories: pick.accessories,
    rationale,
    rating,
    weather: w,
    source: 'local',
  };
}

/* ------------------------------------------------------------------ */
/* Rating                                                              */
/* ------------------------------------------------------------------ */

function harmonyOf(selected: WardrobeItem[]): ColorHarmony {
  const seen = new Set<string>();
  const palette: { name: string; hex: string }[] = [];
  for (const i of selected) {
    const k = i.color_hex.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    palette.push({ name: i.color, hex: i.color_hex });
  }
  const chromatic = palette.filter((p) => !isNeutralHex(p.hex));
  const neutralNames = new Set(palette.filter((p) => isNeutralHex(p.hex)).map((p) => nearestColorName(p.hex)));

  if (palette.length === 0) {
    return { scheme: 'Neutral Monochrome', score: 7, palette, notes: 'Pick a few pieces to see how their colours work together.' };
  }
  if (chromatic.length === 0) {
    if (neutralNames.size <= 2) {
      return { scheme: 'Neutral Monochrome', score: 9.2, palette, notes: 'A tight neutral palette reads calm, intentional and effortlessly cohesive.' };
    }
    return { scheme: 'Tonal Neutrals', score: 8.8, palette, notes: 'Several neutrals in layered tones feel refined without competing for attention.' };
  }
  if (chromatic.length === 1) {
    const sat = hexToHsl(chromatic[0].hex).s;
    return {
      scheme: 'Tonal Neutrals + Accent',
      score: sat > 0.7 ? 8.5 : 9,
      palette,
      notes: `${chromatic[0].name} is the single accent against a neutral base, giving the look a clear focal point.`,
    };
  }
  const d = hueDiff(hexToHsl(chromatic[0].hex).h, hexToHsl(chromatic[1].hex).h);
  if (d >= 150) {
    return { scheme: 'Complementary', score: chromatic.length > 2 ? 7.4 : 8.2, palette, notes: 'Opposite hues create lively contrast; keep the rest of the outfit neutral to balance it.' };
  }
  if (d <= 45) {
    return { scheme: 'Analogous', score: 8.6, palette, notes: 'Neighbouring hues blend smoothly for a harmonious, tonal result.' };
  }
  return { scheme: 'High Contrast', score: chromatic.length > 2 ? 6.2 : 6.9, palette, notes: 'Several unrelated colours compete; swap one piece for a neutral to calm the palette.' };
}

function idealWarmth(temp: number): number {
  if (temp >= 28) return 1;
  if (temp >= 24) return 1.5;
  if (temp >= 18) return 2;
  if (temp >= 13) return 3.5;
  return 5;
}

function bodyProportionNote(bodyShape?: BodyShape, heightCm?: number, waistIn?: number, fit?: Fit): string {
  if (!bodyShape && !fit && !heightCm && !waistIn) return '';
  const bits: string[] = [];
  if (bodyShape === 'petite' || (heightCm != null && heightCm < 162)) {
    bits.push('cropped or tucked tops elongate the leg line');
  } else if (bodyShape === 'hourglass') {
    bits.push('gentle waist definition balances shoulder and hip volume');
  } else if (bodyShape === 'athletic') {
    bits.push('structured shoulders with relaxed tapered trousers create clean movement');
  } else if (bodyShape === 'broad') {
    bits.push('vertical open coat or jacket lines lengthen the torso cleanly');
  } else if (bodyShape === 'slim') {
    bits.push('layered textures add depth without overwhelming the frame');
  }
  if (fit === 'oversized' || fit === 'extra-oversized') {
    bits.push(`pair the ${fit.replace('-', ' ')} drape with cleaner lines below to keep proportions sharp`);
  } else if (fit === 'fitted') {
    bits.push('a tailored fit keeps seams aligned to the shoulders and waist');
  }
  return bits.length ? `Proportion tip: ${bits.join('; ')}.` : '';
}

function suggestAddition(
  selected: WardrobeItem[],
  occasion: Occasion | null,
  weather: Weather | null,
  all: WardrobeItem[],
  body?: { bodyShape?: BodyShape; heightCm?: number; waistIn?: number; fit?: Fit },
): string {
  const ids = new Set(selected.map((s) => s.id));
  const free = all.filter((i) => isClean(i) && !ids.has(i.id));
  const has = (type: string) => selected.some((s) => s.type === type);
  const find = (type: string) => free.find((i) => i.type === type);
  const parts: WardrobeItem[] = [];
  const bottomType = selected.find((s) => s.category === 'Bottoms')?.type;
  const formalish = occasion === 'Formal / Presentation' || occasion === 'Smart Casual';

  if (formalish && !has('Belt') && bottomType && ['Trousers', 'Chinos', 'Jeans'].includes(bottomType)) {
    const b = find('Belt');
    if (b) parts.push(b);
  }
  if (formalish && !has('Watch')) {
    const w = find('Watch');
    if (w) parts.push(w);
  }
  const live = liveWeather(weather);
  if (live && live.icon === 'clear' && live.temp_c >= 24 && !has('Sunglasses') && parts.length < 2) {
    const g = find('Sunglasses');
    if (g) parts.push(g);
  }
  if (live && live.temp_c <= 16 && !selected.some((s) => isOuterwear(s))) {
    const o = free.find((i) => isOuterwear(i) && i.warmth >= 3);
    if (o) parts.unshift(o);
  }
  if (parts.length === 0 && !selected.some((s) => s.category === 'Accessories')) {
    const a = free.find((i) => i.category === 'Accessories');
    if (a) parts.push(a);
  }
  if (parts.length === 0) {
    const a = free.find((i) => i.category === 'Accessories' && !has(i.type));
    if (a) parts.push(a);
  }
  const names = parts.slice(0, 2).map((p) => p.name);
  const prop = bodyProportionNote(body?.bodyShape, body?.heightCm, body?.waistIn, body?.fit);
  const baseMsg =
    names.length === 2
      ? `Add your ${names[0]} and ${names[1]} to sharpen the silhouette.`
      : names.length === 1
        ? `Add your ${names[0]} to finish the look with a deliberate detail.`
        : selected.length < 3
          ? 'Add a top, bottom and shoes so the outfit reads as one complete look.'
          : 'This combination is balanced as it stands — keep accessories minimal and let the pieces speak.';
  return prop ? `${baseMsg} ${prop}` : baseMsg;
}

export function scoreOutfit(
  selected: WardrobeItem[],
  occasion: Occasion | null | undefined,
  weather: Weather | null,
  allItems: WardrobeItem[],
  body?: { bodyShape?: BodyShape; heightCm?: number; waistIn?: number; fit?: Fit },
): OutfitRating {
  const harmony = harmonyOf(selected);

  const core = selected.filter((i) => i.category !== 'Accessories');
  let occScore = 7.5;
  if (occasion && core.length) {
    const avg = core.reduce((a, i) => a + formalityFit(i.formality, occasion) + (i.occasion === occasion ? 0.15 : 0), 0) / core.length;
    occScore = clamp(3.5 + avg * 6.3, 3.5, 9.8);
  }

  const liveW = liveWeather(weather);
  let weatherScore = 8;
  if (liveW) {
    const layers = selected.filter((i) => i.category === 'Tops');
    const actual = layers.reduce((a, i) => a + i.warmth, 0);
    const diff = Math.abs(actual - idealWarmth(liveW.temp_c));
    weatherScore = 10 - diff * 2.1;
    const shoes = selected.find((i) => i.category === 'Footwear');
    if (liveW.is_rainy && shoes) weatherScore += shoes.type === 'Boots' ? 0.6 : hexToHsl(shoes.color_hex).l > 0.75 ? -1 : 0;
    weatherScore = clamp(weatherScore, 4, 9.8);
  }

  const hasTop = selected.some((i) => i.category === 'Tops');
  const hasBottom = selected.some((i) => i.category === 'Bottoms');
  const hasShoes = selected.some((i) => i.category === 'Footwear');
  const accCount = selected.filter((i) => i.category === 'Accessories').length;
  let sil = 6.8;
  sil += hasTop ? 0.8 : -1.8;
  sil += hasBottom ? 0.8 : -1.8;
  sil += hasShoes ? 0.6 : -1.2;
  if (accCount >= 1 && accCount <= 3) sil += 0.7;
  if (accCount > 3) sil -= 0.5;
  if (selected.some((i) => i.category === 'Tops' && isOuterwear(i)) && selected.filter((i) => i.category === 'Tops').length > 1) sil += 0.4;
  const topsWarm = selected.filter((i) => i.category === 'Tops' && i.warmth >= 4).length;
  const bottomsWarm = selected.filter((i) => i.category === 'Bottoms' && i.warmth >= 4).length;
  if (topsWarm && bottomsWarm) sil -= 1;
  sil = clamp(sil, 3.5, 9.6);

  const breakdown: RatingBreakdown[] = [
    { label: 'Color Harmony', score: round1(harmony.score) },
    { label: 'Occasion Fit', score: round1(occScore) },
    { label: 'Weather Fit', score: round1(weatherScore) },
    { label: 'Silhouette Balance', score: round1(sil) },
  ];
  const overall = harmony.score * 0.3 + occScore * 0.3 + weatherScore * 0.2 + sil * 0.2;
  return {
    score: round1(clamp(overall, 0, 9.8)),
    harmony,
    breakdown,
    advice: suggestAddition(selected, occasion ?? null, weather, allItems, body),
  };
}

/* ------------------------------------------------------------------ */
/* Trip capsule                                                        */
/* ------------------------------------------------------------------ */

function inferOccasion(desc: string): { occasion: Occasion; labels: string[] } {
  const d = lc(desc);
  if (/(wedding|festiv|diwali|sangeet|puja|reception|eid|ethnic)/.test(d)) {
    return { occasion: 'Ethnic / Festive', labels: ['Ceremony', 'Celebration Evening', 'Family Gathering', 'Farewell Brunch'] };
  }
  if (/(interview|conference|presentation|business|meeting|formal|seminar)/.test(d)) {
    return { occasion: 'Formal / Presentation', labels: ['Opening Session', 'Main Presentation', 'Networking Dinner', 'Wrap-Up'] };
  }
  if (/(party|club|night|birthday|concert)/.test(d)) {
    return { occasion: 'Party / Night Out', labels: ['Arrival', 'Night Out', 'Late Brunch', 'Farewell Evening'] };
  }
  if (/(beach|trip|travel|holiday|vacation|hike|road|getaway|weekend)/.test(d)) {
    return { occasion: 'Smart Casual', labels: ['Travel Day', 'Exploring', 'Dinner Out', 'Easy Day'] };
  }
  return { occasion: 'College / Everyday', labels: ['Opening Day', 'Main Day', 'Workshop Day', 'Closing Day'] };
}

export function planTrip(items: WardrobeItem[], req: TripRequest, weather: Weather | null): PackingPlan {
  const live = liveWeather(weather);
  const { occasion, labels } = inferOccasion(req.description);
  const days = clamp(Math.round(req.days || 1), 1, 10);
  const mood: Mood = occasion === 'Formal / Presentation' ? 'Sharp' : occasion === 'Party / Night Out' ? 'Bold' : 'Minimal & Clean';
  const ctx: Ctx = { occasion, mood, weather: live, variant: 0 };
  const clean = items.filter(isClean);
  const cold = !!live && live.temp_c <= 16;
  const warm = !!live && live.temp_c >= 26;
  const wantOuter = cold || !!live?.is_rainy || occasion === 'Formal / Presentation';

  const rank = (cat: Category, filter?: (i: WardrobeItem) => boolean) =>
    clean
      .filter((i) => i.category === cat && (!filter || filter(i)))
      .map((i) => ({ i, s: itemScore(i, ctx, []) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.i);

  const tops = rank('Tops', (i) => !HEAVY_OUTER.includes(i.type) && (!warm || i.warmth < 3));
  const fallbackTops = tops.length >= 2 ? tops : rank('Tops', (i) => !warm || i.warmth < 3);
  const bottoms = rank('Bottoms');
  const shoes = rank('Footwear');
  const accs = rank('Accessories');
  const outers = rank('Tops', (i) => HEAVY_OUTER.includes(i.type) && (!warm || i.warmth < 3));

  const nTops = days <= 2 ? 2 : 3;
  const capTops = fallbackTops.slice(0, nTops);
  const capBottoms = bottoms.slice(0, days >= 3 ? 2 : 1);
  const capShoes = shoes.slice(0, days >= 4 ? 2 : 1);
  const capOuter = wantOuter ? outers.slice(0, 1) : [];
  const accLimit = Math.max(1, Math.min(2, 8 - (capTops.length + capBottoms.length + capShoes.length + capOuter.length)));
  const capAcc: WardrobeItem[] = [];
  const types = new Set<string>();
  for (const a of accs) {
    if (capAcc.length >= accLimit) break;
    if (types.has(a.type)) continue;
    types.add(a.type);
    capAcc.push(a);
  }
  const capsule = [...capTops, ...capBottoms, ...capShoes, ...capOuter, ...capAcc];

  const outfitCount = Math.max(3, days);
  const outfits: PackingOutfit[] = [];
  for (let d = 0; d < outfitCount; d += 1) {
    const top = capTops[d % Math.max(1, capTops.length)];
    const bottom = capBottoms[(d + Math.floor(d / Math.max(1, capTops.length))) % Math.max(1, capBottoms.length)];
    const shoe = capShoes[(d + Math.floor(d / 2)) % Math.max(1, capShoes.length)];
    const acc = capAcc[d % Math.max(1, capAcc.length)];
    const outer = capOuter[0];
    const ids = [top, outer && (cold || d % 2 === 0) ? outer : undefined, bottom, shoe, acc]
      .filter((x): x is WardrobeItem => !!x)
      .map((x) => x.id);
    const label = labels[d % labels.length];
    const names = [top, bottom].filter(Boolean).map((x) => x!.name);
    outfits.push({
      // >= 3 looks for short trips are spread over the real days (2 days -> day 1, 1, 2), never a phantom extra day.
      day: outfitCount > days ? Math.floor((d * days) / outfitCount) + 1 : d + 1,
      label: `Day ${d + 1} · ${label}`,
      item_ids: Array.from(new Set(ids)),
      note: names.length ? `${names.join(' + ')}${shoe ? `, grounded by ${shoe.name}` : ''}.` : 'Mix and match from your capsule.',
    });
  }

  const short = req.description.trim() ? req.description.trim().replace(/^[a-z]/, (c) => c.toUpperCase()) : 'Trip';
  const tips: string[] = [
    `Every piece is clean and ready — ${capsule.length} items cover ${outfitCount} outfits, so you can travel light.`,
  ];
  if (live) {
    tips.push(
      live.is_rainy
        ? `Rain is forecast in ${live.city}; keep boots or darker bottoms accessible and pack a light layer.`
        : warm
          ? `${live.city} is warm at ${Math.round(live.temp_c)}°C, so the capsule leans on breathable, lighter pieces.`
          : cold
            ? `${live.city} is chilly at ${Math.round(live.temp_c)}°C; layer the jacket over your tops.`
            : `${live.city} sits at ${Math.round(live.temp_c)}°C, which is easy to layer either way.`,
    );
  }
  tips.push('Roll tops and keep shoes in a separate bag so the capsule stays crisp on arrival.');
  const neutralShare = capsule.filter((i) => isNeutralHex(i.color_hex)).length / Math.max(1, capsule.length);
  tips.push(neutralShare >= 0.6 ? 'A mostly neutral palette means any top works with any bottom.' : 'Pair the colourful piece with neutrals to keep every combination wearable.');

  return {
    title: `${days}-Day Capsule`,
    summary: `A ${capsule.length}-piece capsule for "${short}" built only from clean items, fitting ${occasion.toLowerCase()} dressing.`,
    items: capsule,
    outfits,
    weather,
    tips: tips.slice(0, 4),
    source: 'local',
  };
}

/* ------------------------------------------------------------------ */
/* Duplicate detection + compatibility                                 */
/* ------------------------------------------------------------------ */

const SYNONYMS: Record<string, string> = {
  tee: 'tshirt', tees: 'tshirt', 't-shirt': 'tshirt', tshirts: 'tshirt', shirts: 'shirt', crewneck: 'crew', 'crew-neck': 'crew',
  pant: 'trousers', pants: 'trousers', trouser: 'trousers', jean: 'jeans', denims: 'denim', sneaker: 'sneakers', trainers: 'sneakers',
  shoe: 'shoes', boot: 'boots', sunglass: 'sunglasses', shades: 'sunglasses', hoody: 'hoodie', hoodies: 'hoodie', jumper: 'sweater', grey: 'gray',
};
const STOP = new Set(['a', 'an', 'the', 'and', 'with', 'of', 'in', 'for', 'my', 'new', 'classic', 'basic']);

function tokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of lc(text).match(/[a-z0-9-]+/g) ?? []) {
    const w = SYNONYMS[raw] ?? raw;
    if (w && !STOP.has(w)) out.add(w);
  }
  return out;
}

function findSimilar(items: WardrobeItem[], d: DetectedItem, limit = 5): { item: WardrobeItem; score: number }[] {
  const query = tokens(`${d.name} ${d.type} ${d.color}`);
  const typeQuery = tokens(d.type);
  const out: { item: WardrobeItem; score: number }[] = [];
  for (const item of items) {
    if (item.category !== d.category) continue;
    const itTokens = tokens(`${item.name} ${item.type} ${item.color}`);
    const typeTokens = tokens(item.type);
    let inter = 0;
    query.forEach((q) => {
      if (itTokens.has(q)) inter += 1;
    });
    const overlap = query.size ? inter / query.size : 0;
    let typeHit = 0;
    typeQuery.forEach((q) => {
      if (typeTokens.has(q)) typeHit = 1;
    });
    const text = Math.min(1, 0.6 * overlap + 0.6 * typeHit);
    const color = colorSimilarity(d.color_hex, item.color_hex);
    const score = Math.round((0.6 * text + 0.4 * color) * 1000) / 1000;
    if (score > 0.25) out.push({ item, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

function pairColorScore(a: string, b: string): number {
  const na = isNeutralHex(a);
  const nb = isNeutralHex(b);
  if (na && nb) return colorDistance(a, b) < 40 ? 0.7 : 0.9;
  if (na || nb) return 0.85;
  const d = hueDiff(hexToHsl(a).h, hexToHsl(b).h);
  if (d >= 150) return 0.7;
  if (d <= 40) return 0.75;
  return 0.4;
}

export function analyzePurchase(detected: DetectedItem, items: WardrobeItem[], imageUrl: string | null): ShoppingAnalysis {
  const similar = findSimilar(items, detected);
  const dupes = similar.filter((s) => s.score >= 0.72).map((s) => s.item);
  let message: string;
  if (!dupes.length) message = 'Nothing like this in your closet yet — it would be a fresh addition.';
  else if (dupes.length === 1) message = `You already own a similar piece: your ${dupes[0].name}.`;
  else message = `You already own ${dupes.length} similar ${lc(dupes[0].color)} ${lc(dupes[0].type)}s.`;

  const targets: Category[] =
    detected.category === 'Tops'
      ? ['Bottoms', 'Footwear', 'Accessories']
      : detected.category === 'Bottoms'
        ? ['Tops', 'Footwear', 'Accessories']
        : detected.category === 'Footwear'
          ? ['Tops', 'Bottoms', 'Accessories']
          : ['Tops', 'Bottoms', 'Footwear'];

  const pairs: ShoppingPair[] = [];
  const scores: number[] = [];
  for (const cat of targets) {
    const ranked = items
      .filter((i) => i.category === cat)
      .map((i) => {
        const cs = pairColorScore(detected.color_hex, i.color_hex);
        const ff = formalityFit(i.formality, detected.occasion);
        return { i, s: cs * 0.65 + ff * 0.25 + (isClean(i) ? 0.1 : 0) };
      })
      .sort((a, b) => b.s - a.s);
    const take = cat === targets[0] ? 2 : 1;
    for (const r of ranked.slice(0, take)) {
      if (r.s < 0.55) continue;
      const neutral = isNeutralHex(r.i.color_hex);
      const reason = neutral
        ? `${r.i.color} is a neutral base that lets the ${lc(detected.color)} ${lc(detected.type)} lead.`
        : `${r.i.color} and ${lc(detected.color)} sit well together in tone and weight.`;
      pairs.push({ item: r.i, reason: r.i.formality === detected.formality ? `${reason} Both read ${lc(r.i.formality)}.` : reason });
      scores.push(r.s);
    }
  }

  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const coverage = Math.min(1, pairs.length / 3);
  let score = Math.round(clamp(30 + 70 * avg * coverage, 0, 100));
  const isDup = dupes.length > 0;
  if (isDup) score = Math.max(0, score - 25);

  const verdict: ShoppingAnalysis['verdict'] = isDup ? 'Skip' : score >= 72 ? 'Buy' : score >= 52 ? 'Consider' : 'Skip';
  const verdictReason = isDup
    ? `Your closet already covers this: ${message.replace(/\.$/, '')}.`
    : verdict === 'Buy'
      ? `It pairs with ${pairs.length} pieces you already own and fills a gap in your closet.`
      : verdict === 'Consider'
        ? 'It works with some of your wardrobe, but check it fits the way you actually dress.'
        : 'It would have few natural partners in your current closet.';
  const summary = pairs.length
    ? `Pairs with ${pairs.slice(0, 3).map((p) => p.item.name).join(', ')}.`
    : 'No strong pairings found in your current closet.';

  return {
    detected,
    duplicate_alert: { is_duplicate: isDup, message, similar_items: dupes },
    compatibility: { score, pairs, summary },
    verdict,
    verdict_reason: verdictReason,
    image_url: imageUrl,
    source: 'local',
  };
}

/* ------------------------------------------------------------------ */
/* Weather                                                             */
/* ------------------------------------------------------------------ */

const FALLBACK_COORDS: Record<string, { latitude: number; longitude: number; name: string; country: string }> = {
  gwalior: { latitude: 26.22983, longitude: 78.17337, name: 'Gwalior', country: 'IN' },
  delhi: { latitude: 28.65195, longitude: 77.23149, name: 'Delhi', country: 'IN' },
  'new delhi': { latitude: 28.6139, longitude: 77.209, name: 'New Delhi', country: 'IN' },
  mumbai: { latitude: 19.07283, longitude: 72.88261, name: 'Mumbai', country: 'IN' },
  bengaluru: { latitude: 12.97194, longitude: 77.59369, name: 'Bengaluru', country: 'IN' },
  bangalore: { latitude: 12.97194, longitude: 77.59369, name: 'Bengaluru', country: 'IN' },
  london: { latitude: 51.50853, longitude: -0.12574, name: 'London', country: 'GB' },
  'new york': { latitude: 40.71427, longitude: -74.00597, name: 'New York', country: 'US' },
};

export function unavailableWeather(city: string, error?: string | null): Weather {
  return {
    city: city.trim() || 'Gwalior',
    country: null,
    temp_c: null,
    feels_like_c: null,
    condition: 'Unavailable',
    description: 'Live weather unavailable',
    humidity: null,
    wind_kph: null,
    is_rainy: false,
    is_live: false,
    is_day: null,
    icon: 'mist',
    source: 'unavailable',
    error: error ?? null,
  };
}

export const mockWeather = unavailableWeather;

function mapWmo(code: number): { condition: string; description: string; icon: WeatherIcon; rainy: boolean } {
  if (code === 0) return { condition: 'Clear', description: 'clear sky', icon: 'clear', rainy: false };
  if (code === 1) return { condition: 'Clear', description: 'mainly clear', icon: 'clear', rainy: false };
  if (code === 2 || code === 3) return { condition: 'Clouds', description: code === 2 ? 'partly cloudy' : 'overcast', icon: 'clouds', rainy: false };
  if (code === 45 || code === 48) return { condition: 'Mist', description: 'fog', icon: 'mist', rainy: false };
  if (code >= 51 && code <= 57) return { condition: 'Drizzle', description: 'light drizzle', icon: 'drizzle', rainy: true };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { condition: 'Rain', description: 'rain', icon: 'rain', rainy: true };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { condition: 'Snow', description: 'snowfall', icon: 'snow', rainy: false };
  if (code >= 95) return { condition: 'Thunderstorm', description: 'thunderstorm', icon: 'storm', rainy: true };
  return { condition: 'Clouds', description: 'cloudy', icon: 'clouds', rainy: false };
}

async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Keyless browser-direct current weather lookup via Open-Meteo (Celsius, local timezone). Returns null on failure. */
export async function fetchOpenMeteo(city: string): Promise<Weather | null> {
  try {
    let place: { name: string; country?: string; latitude: number; longitude: number } | undefined;
    try {
      const geo = await fetchJson<{ results?: { name: string; country?: string; latitude: number; longitude: number }[] }>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      );
      place = geo.results?.[0];
    } catch {
      /* fall through to built-in coordinates for common cities */
    }
    if (!place) place = FALLBACK_COORDS[city.trim().toLowerCase()];
    if (!place) return null;

    const data = await fetchJson<{
      current?: {
        temperature_2m: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        precipitation?: number;
        is_day?: number;
      };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,is_day&timezone=auto&temperature_unit=celsius`,
    );
    const cur = data.current;
    if (!cur || typeof cur.temperature_2m !== 'number') return null;
    const m = mapWmo(cur.weather_code ?? 0);
    return {
      city: place.name,
      country: place.country ?? null,
      temp_c: Math.round(cur.temperature_2m * 10) / 10,
      feels_like_c: Math.round((cur.apparent_temperature ?? cur.temperature_2m) * 10) / 10,
      condition: m.condition,
      description: m.description,
      humidity: Math.round(cur.relative_humidity_2m ?? 50),
      wind_kph: Math.round(cur.wind_speed_10m ?? 0),
      is_rainy: m.rainy || (cur.precipitation ?? 0) > 0.2,
      is_live: true,
      is_day: typeof cur.is_day === 'number' ? cur.is_day === 1 : null,
      icon: m.icon,
      source: 'open-meteo',
      error: null,
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Canvas heuristic scan                                               */
/* ------------------------------------------------------------------ */

interface KeywordRule {
  re: RegExp;
  category: Category;
  type: string;
  formality: Formality;
  warmth: number;
  season: Season;
  occasion: Occasion;
}

const KEYWORDS: KeywordRule[] = [
  { re: /(hoodie|hoody)/, category: 'Tops', type: 'Hoodie', formality: 'Athleisure', warmth: 4, season: 'Winter', occasion: 'College / Everyday' },
  { re: /(sweatshirt|crewneck)/, category: 'Tops', type: 'Sweatshirt', formality: 'Casual', warmth: 3, season: 'Winter', occasion: 'College / Everyday' },
  { re: /(sweater|jumper|knit)/, category: 'Tops', type: 'Sweater', formality: 'Smart Casual', warmth: 3, season: 'Winter', occasion: 'Smart Casual' },
  { re: /(blazer|suit)/, category: 'Tops', type: 'Blazer', formality: 'Formal', warmth: 2, season: 'All-Season', occasion: 'Formal / Presentation' },
  { re: /(coat|trench|overcoat)/, category: 'Tops', type: 'Coat', formality: 'Formal', warmth: 4, season: 'Winter', occasion: 'Formal / Presentation' },
  { re: /(jacket|bomber|denim-jacket)/, category: 'Tops', type: 'Jacket', formality: 'Smart Casual', warmth: 3, season: 'Winter', occasion: 'Party / Night Out' },
  { re: /(overshirt|flannel)/, category: 'Tops', type: 'Overshirt', formality: 'Casual', warmth: 3, season: 'Winter', occasion: 'College / Everyday' },
  { re: /(kurti)/, category: 'Tops', type: 'Kurti', formality: 'Festive', warmth: 1, season: 'All-Season', occasion: 'Ethnic / Festive' },
  { re: /(kurta)/, category: 'Tops', type: 'Kurta', formality: 'Festive', warmth: 1, season: 'All-Season', occasion: 'Ethnic / Festive' },
  { re: /(blouse|wrap)/, category: 'Tops', type: 'Blouse', formality: 'Smart Casual', warmth: 1, season: 'Spring/Autumn', occasion: 'Smart Casual' },
  { re: /(cami)/, category: 'Tops', type: 'Cami', formality: 'Smart Casual', warmth: 0, season: 'Summer', occasion: 'Party / Night Out' },
  { re: /(polo)/, category: 'Tops', type: 'Polo', formality: 'Smart Casual', warmth: 1, season: 'Summer', occasion: 'Smart Casual' },
  { re: /(shirt|oxford|button)/, category: 'Tops', type: 'Shirt', formality: 'Smart Casual', warmth: 1, season: 'All-Season', occasion: 'Smart Casual' },
  { re: /(tee|t-shirt|tshirt|graphic)/, category: 'Tops', type: 'T-Shirt', formality: 'Casual', warmth: 1, season: 'Summer', occasion: 'College / Everyday' },
  { re: /(jogger|sweatpant|track)/, category: 'Bottoms', type: 'Joggers', formality: 'Athleisure', warmth: 2, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(palazzo)/, category: 'Bottoms', type: 'Palazzo', formality: 'Festive', warmth: 1, season: 'All-Season', occasion: 'Ethnic / Festive' },
  { re: /(jean|denim)/, category: 'Bottoms', type: 'Jeans', formality: 'Casual', warmth: 2, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(chino)/, category: 'Bottoms', type: 'Chinos', formality: 'Smart Casual', warmth: 2, season: 'All-Season', occasion: 'Smart Casual' },
  { re: /(cargo)/, category: 'Bottoms', type: 'Cargo Pants', formality: 'Casual', warmth: 2, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(short)/, category: 'Bottoms', type: 'Shorts', formality: 'Casual', warmth: 1, season: 'Summer', occasion: 'College / Everyday' },
  { re: /(skirt)/, category: 'Bottoms', type: 'Skirt', formality: 'Smart Casual', warmth: 1, season: 'Summer', occasion: 'Smart Casual' },
  { re: /(trouser|pant|slacks)/, category: 'Bottoms', type: 'Trousers', formality: 'Formal', warmth: 2, season: 'All-Season', occasion: 'Formal / Presentation' },
  { re: /(jutti)/, category: 'Footwear', type: 'Juttis', formality: 'Festive', warmth: 1, season: 'All-Season', occasion: 'Ethnic / Festive' },
  { re: /(sneaker|trainer|running|shoe-white)/, category: 'Footwear', type: 'Sneakers', formality: 'Casual', warmth: 1, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(boot)/, category: 'Footwear', type: 'Boots', formality: 'Smart Casual', warmth: 3, season: 'Winter', occasion: 'Smart Casual' },
  { re: /(loafer|oxford-shoe|formal-shoe|derby)/, category: 'Footwear', type: 'Loafers', formality: 'Formal', warmth: 1, season: 'All-Season', occasion: 'Formal / Presentation' },
  { re: /(sandal|slipper|flip)/, category: 'Footwear', type: 'Sandals', formality: 'Casual', warmth: 0, season: 'Summer', occasion: 'College / Everyday' },
  { re: /(heel)/, category: 'Footwear', type: 'Heels', formality: 'Formal', warmth: 1, season: 'All-Season', occasion: 'Party / Night Out' },
  { re: /(shoe)/, category: 'Footwear', type: 'Sneakers', formality: 'Casual', warmth: 1, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(sunglass|shades)/, category: 'Accessories', type: 'Sunglasses', formality: 'Casual', warmth: 0, season: 'Summer', occasion: 'College / Everyday' },
  { re: /(necktie|\btie\b)/, category: 'Accessories', type: 'Tie', formality: 'Formal', warmth: 0, season: 'All-Season', occasion: 'Formal / Presentation' },
  { re: /(watch)/, category: 'Accessories', type: 'Watch', formality: 'Smart Casual', warmth: 0, season: 'All-Season', occasion: 'Smart Casual' },
  { re: /(necklace|chain)/, category: 'Accessories', type: 'Necklace', formality: 'Smart Casual', warmth: 0, season: 'All-Season', occasion: 'Party / Night Out' },
  { re: /(earring)/, category: 'Accessories', type: 'Earrings', formality: 'Festive', warmth: 0, season: 'All-Season', occasion: 'Ethnic / Festive' },
  { re: /(dupatta)/, category: 'Accessories', type: 'Dupatta', formality: 'Festive', warmth: 1, season: 'All-Season', occasion: 'Ethnic / Festive' },
  { re: /(belt)/, category: 'Accessories', type: 'Belt', formality: 'Smart Casual', warmth: 0, season: 'All-Season', occasion: 'Smart Casual' },
  { re: /(tote)/, category: 'Accessories', type: 'Tote Bag', formality: 'Smart Casual', warmth: 0, season: 'All-Season', occasion: 'Formal / Presentation' },
  { re: /(crossbody)/, category: 'Accessories', type: 'Crossbody Bag', formality: 'Casual', warmth: 0, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(bag|backpack)/, category: 'Accessories', type: 'Bag', formality: 'Casual', warmth: 0, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(cap|hat|beanie)/, category: 'Accessories', type: 'Cap', formality: 'Casual', warmth: 0, season: 'All-Season', occasion: 'College / Everyday' },
  { re: /(scarf|muffler)/, category: 'Accessories', type: 'Scarf', formality: 'Casual', warmth: 1, season: 'Winter', occasion: 'College / Everyday' },
];

const DEFAULT_TOP: KeywordRule = KEYWORDS.find((k) => k.type === 'T-Shirt')!;

function matchKeyword(hint: string, filter?: Category): KeywordRule | null {
  const h = lc(hint).replace(/[_\s.]+/g, '-');
  for (const k of KEYWORDS) {
    if (filter && k.category !== filter) continue;
    if (k.re.test(h)) return k;
  }
  return null;
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unsupported image'));
    };
    img.src = url;
  });
}

function cropToDataUrl(img: HTMLImageElement, x: number, y: number, w: number, h: number, maxDim = 480): string {
  const sx = Math.round(clamp(x, 0, 1) * img.naturalWidth);
  const sy = Math.round(clamp(y, 0, 1) * img.naturalHeight);
  const sw = Math.max(1, Math.round(clamp(w, 0, 1 - clamp(x, 0, 1)) * img.naturalWidth));
  const sh = Math.max(1, Math.round(clamp(h, 0, 1 - clamp(y, 0, 1)) * img.naturalHeight));
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

interface Sampler {
  data: ImageData;
  w: number;
  h: number;
  bg: [number, number, number];
}

function makeSampler(img: HTMLImageElement): Sampler | null {
  const scale = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale));
  const h = Math.max(8, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  // background estimate: average of border pixels
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  const edge = Math.max(1, Math.round(Math.min(w, h) * 0.06));
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (x < edge || y < edge || x >= w - edge || y >= h - edge) {
        const i = (y * w + x) * 4;
        r += data.data[i];
        g += data.data[i + 1];
        b += data.data[i + 2];
        n += 1;
      }
    }
  }
  return { data, w, h, bg: [r / n, g / n, b / n] };
}

/** Dominant non-background colour inside a normalized region. */
function dominantColor(s: Sampler, x0: number, y0: number, x1: number, y1: number): string {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const bgHex = rgbToHex(...s.bg);
  const collect = (rejectBg: boolean) => {
    buckets.clear();
    for (let y = Math.floor(y0 * s.h); y < Math.ceil(y1 * s.h); y += 1) {
      for (let x = Math.floor(x0 * s.w); x < Math.ceil(x1 * s.w); x += 1) {
        const i = (y * s.w + x) * 4;
        if (s.data.data[i + 3] < 128) continue;
        const r = s.data.data[i];
        const g = s.data.data[i + 1];
        const b = s.data.data[i + 2];
        if (rejectBg && colorDistance(rgbToHex(r, g, b), bgHex) < 70) continue;
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
        e.n += 1;
        e.r += r;
        e.g += g;
        e.b += b;
        buckets.set(key, e);
      }
    }
  };
  collect(true);
  if (buckets.size === 0) collect(false);
  let top: { n: number; r: number; g: number; b: number } | null = null;
  buckets.forEach((e) => {
    if (!top || e.n > top.n) top = e;
  });
  if (!top) return '#9CA3AF';
  const t = top as { n: number; r: number; g: number; b: number };
  return rgbToHex(t.r / t.n, t.g / t.n, t.b / t.n);
}

function inferFit(hint: string, typ: string): Fit {
  const h = lc(hint);
  if (/(extra[-_ ]?oversized|baggy|super[-_ ]?boxy)/.test(h)) return 'extra-oversized';
  if (/(oversized|relaxed|wide[-_ ]?leg|palazzo|cargo)/.test(h)) return 'oversized';
  if (/(fitted|slim|skinny|tailored|wrap|cami|ribbed)/.test(h)) return 'fitted';
  if (['Cami', 'Blouse', 'Knit Top'].includes(typ)) return 'fitted';
  if (['Palazzo', 'Cargo Pants'].includes(typ)) return 'oversized';
  return 'regular';
}

function buildDetected(
  rule: KeywordRule,
  hex: string,
  bbox: DetectedItem['bbox'],
  imageUrl: string | null,
  confidence: number,
  hint = '',
): DetectedItem {
  const colorName = nearestColorName(hex);
  return {
    temp_id: uid('tmp'),
    name: `${colorName} ${rule.type}`,
    category: rule.category,
    type: rule.type,
    color: colorName,
    color_hex: hex.toUpperCase(),
    formality: rule.formality,
    season: rule.season,
    occasion: rule.occasion,
    warmth: rule.warmth,
    fit: inferFit(hint, rule.type),
    gender: 'unisex',
    confidence,
    bbox,
    image_url: imageUrl,
  };
}

/** Offline, Gemini-free detection: colour sampling on a canvas plus filename keyword hints. */
export async function heuristicScan(file: File, mode: ScanMode): Promise<ScanResult> {
  const img = await loadImage(file);
  const sampler = makeSampler(img);
  const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
  const resolved: 'single' | 'outfit' = mode === 'auto' ? (aspect > 1.25 ? 'outfit' : 'single') : mode;
  const full = cropToDataUrl(img, 0, 0, 1, 1);
  const hint = file.name;
  const notes =
    'Offline heuristic detection: colours are sampled from the image and garment types are guessed from the file name. Connect the backend with a Gemini key for true item detection.';

  if (resolved === 'single') {
    const rule = matchKeyword(hint) ?? DEFAULT_TOP;
    const hex = sampler ? dominantColor(sampler, 0.2, 0.2, 0.8, 0.8) : '#9CA3AF';
    return {
      mode: 'single',
      items: [buildDetected(rule, hex, null, full, 0.55, hint)],
      image_url: full,
      source: 'fallback',
      notes,
    };
  }

  const keyTop = matchKeyword(hint, 'Tops') ?? DEFAULT_TOP;
  const keyBottom = matchKeyword(hint, 'Bottoms') ?? KEYWORDS.find((k) => k.type === 'Trousers')!;
  const jeansHint = /(jean|denim)/.test(lc(hint));
  const bottomRule = jeansHint ? KEYWORDS.find((k) => k.type === 'Jeans')! : /(suit)/.test(lc(hint)) ? KEYWORDS.find((k) => k.type === 'Trousers')! : keyBottom;
  const shoeRule = matchKeyword(hint, 'Footwear') ?? KEYWORDS.find((k) => k.type === 'Sneakers')!;
  const topRule = /(suit)/.test(lc(hint)) ? KEYWORDS.find((k) => k.type === 'Blazer')! : keyTop;
  const regions: { rule: KeywordRule; y0: number; y1: number }[] = [
    { rule: topRule, y0: 0.18, y1: 0.48 },
    { rule: bottomRule, y0: 0.48, y1: 0.82 },
    { rule: shoeRule, y0: 0.84, y1: 0.98 },
  ];
  const items = regions.map(({ rule, y0, y1 }) => {
    const hex = sampler ? dominantColor(sampler, 0.3, y0, 0.7, y1) : '#9CA3AF';
    const bbox: [number, number, number, number] = [0.2, y0, 0.6, y1 - y0];
    return buildDetected(rule, hex, bbox, cropToDataUrl(img, bbox[0], bbox[1], bbox[2], bbox[3]), 0.5, hint);
  });
  return { mode: 'outfit', items, image_url: full, source: 'fallback', notes };
}
