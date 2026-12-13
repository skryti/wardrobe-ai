import type { BodyParams, BodyShape } from '../types';
import { clamp } from './utils';

/**
 * Parametric body model used by the try-on figure.
 * Everything lives in a fixed 300 x 660 SVG viewBox; the figure stands on y = FOOT_Y.
 * `metricsFor` turns BodyParams into a flat bag of numbers (so it can be interpolated),
 * and the path builders below turn those numbers into smooth cubic-Bezier outlines.
 */

export const VIEW_W = 300;
export const VIEW_H = 660;
export const FOOT_Y = 630;
export const CENTER_X = 150;

export interface Pt {
  x: number;
  y: number;
}

export interface BodyMetrics {
  cx: number;
  top: number;
  H: number;
  footY: number;
  headCy: number;
  headRx: number;
  headRy: number;
  chinY: number;
  neckHalf: number;
  shoulderY: number;
  shoulderHalf: number;
  bustY: number;
  bustHalf: number;
  waistY: number;
  waistHalf: number;
  hipY: number;
  hipHalf: number;
  crotchY: number;
  kneeY: number;
  calfY: number;
  ankleY: number;
}

export const SHAPE_OPTIONS: { id: BodyShape; label: string; hint: string }[] = [
  { id: 'rectangle', label: 'Rectangle', hint: 'Balanced shoulders and hips' },
  { id: 'inverted-triangle', label: 'Athletic', hint: 'Broad shoulders, narrower hips' },
  { id: 'pear', label: 'Pear', hint: 'Fuller hips, softer shoulders' },
  { id: 'hourglass', label: 'Hourglass', hint: 'Defined waist, even curves' },
];

export const SKIN_TONES: { id: string; name: string; hex: string }[] = [
  { id: 'porcelain', name: 'Porcelain', hex: '#F3D9C3' },
  { id: 'sand', name: 'Sand', hex: '#E2B68E' },
  { id: 'honey', name: 'Honey', hex: '#C98F62' },
  { id: 'bronze', name: 'Bronze', hex: '#A8714B' },
  { id: 'umber', name: 'Umber', hex: '#7B4B32' },
  { id: 'espresso', name: 'Espresso', hex: '#4E2F22' },
];

export const DEFAULT_BODY: BodyParams = { shape: 'rectangle', height_cm: 172, waist_in: 32, skin_tone: '#C98F62' };

interface ShapeRatios {
  shoulder: number;
  bust: number;
  waist: number; // multiplier on the waist-slider derived half width
  hip: number;
}

const SHAPES: Record<BodyShape, ShapeRatios> = {
  rectangle: { shoulder: 0.112, bust: 0.104, waist: 1.0, hip: 0.104 },
  'inverted-triangle': { shoulder: 0.14, bust: 0.114, waist: 0.93, hip: 0.092 },
  pear: { shoulder: 0.102, bust: 0.088, waist: 0.95, hip: 0.126 },
  hourglass: { shoulder: 0.115, bust: 0.106, waist: 0.84, hip: 0.12 },
};

export function metricsFor(p: BodyParams): BodyMetrics {
  const height = clamp(p.height_cm, 150, 195);
  const waistIn = clamp(p.waist_in, 24, 42);
  const H = 470 + ((height - 150) / 45) * 125;
  const s = SHAPES[p.shape];
  const top = FOOT_Y - H;
  const waistHalf = H * (0.058 + (waistIn - 24) * 0.0033) * s.waist;
  const bustHalf = Math.max(H * s.bust, waistHalf * 0.98);
  const hipHalf = Math.max(H * s.hip + (waistIn - 33) * H * 0.0008, waistHalf * 1.05);
  const shoulderHalf = Math.max(H * s.shoulder, bustHalf * 1.08);
  const headRy = 0.0625 * H;
  return {
    cx: CENTER_X,
    top,
    H,
    footY: FOOT_Y,
    headCy: top + headRy,
    headRx: 0.047 * H,
    headRy,
    chinY: top + 2 * headRy,
    neckHalf: 0.02 * H + (s.shoulder - 0.1) * H * 0.12,
    shoulderY: top + 0.18 * H,
    shoulderHalf,
    bustY: top + 0.262 * H,
    bustHalf,
    waistY: top + 0.358 * H,
    waistHalf,
    hipY: top + 0.46 * H,
    hipHalf,
    crotchY: top + 0.5 * H,
    kneeY: top + 0.72 * H,
    calfY: top + 0.82 * H,
    ankleY: top + 0.95 * H,
  };
}

export function lerpMetrics(a: BodyMetrics, b: BodyMetrics, t: number): BodyMetrics {
  const out = { ...a } as Record<string, number>;
  const bb = b as unknown as Record<string, number>;
  for (const k of Object.keys(out)) out[k] = out[k] + (bb[k] - out[k]) * t;
  return out as unknown as BodyMetrics;
}

export function metricsDistance(a: BodyMetrics, b: BodyMetrics): number {
  const aa = a as unknown as Record<string, number>;
  const bb = b as unknown as Record<string, number>;
  let d = 0;
  for (const k of Object.keys(aa)) d = Math.max(d, Math.abs(aa[k] - bb[k]));
  return d;
}

/* ------------------------------------------------------------------ path helpers */

export const f = (n: number): string => (Math.round(n * 10) / 10).toString();
const p = (pt: Pt): string => `${f(pt.x)} ${f(pt.y)}`;

/** Catmull-Rom spline through points, emitted as cubic Bezier segments ("C ..."). Pen must already be at pts[0]. */
export function curve(pts: Pt[]): string {
  if (pts.length < 2) return '';
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${p(c1)} ${p(c2)} ${p(p2)}`;
  }
  return d;
}

export function moveCurve(pts: Pt[]): string {
  return `M${p(pts[0])}${curve(pts)}`;
}

const mirror = (pt: Pt, cx: number): Pt => ({ x: 2 * cx - pt.x, y: pt.y });

/* ------------------------------------------------------------------ torso */

/** Half width of the torso at height y (y between bust and the knees). */
export function widthAt(m: BodyMetrics, y: number): number {
  const knots: [number, number][] = [
    [m.bustY, m.bustHalf],
    [m.waistY, m.waistHalf],
    [m.hipY, m.hipHalf],
    [m.crotchY, m.hipHalf * 0.975],
    [m.kneeY, m.hipHalf * 1.06],
    [m.ankleY, m.hipHalf * 1.12],
  ];
  if (y <= knots[0][0]) return knots[0][1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [y0, w0] = knots[i];
    const [y1, w1] = knots[i + 1];
    if (y <= y1) {
      const t = (y - y0) / (y1 - y0);
      const e = t * t * (3 - 2 * t);
      return w0 + (w1 - w0) * e;
    }
  }
  return knots[knots.length - 1][1];
}

/** Left side points from the neck base to just above the bust. */
export function upperSide(m: BodyMetrics, ease = 0): Pt[] {
  const { cx, H } = m;
  return [
    { x: cx - m.neckHalf * 1.2 - ease * 0.2, y: m.shoulderY - 0.016 * H },
    { x: cx - m.shoulderHalf * 0.74 - ease * 0.4, y: m.shoulderY - 0.003 * H },
    { x: cx - m.shoulderHalf - ease * 0.6, y: m.shoulderY + 0.016 * H },
    { x: cx - (m.shoulderHalf * 0.4 + m.bustHalf * 0.6) - ease * 0.8, y: m.shoulderY + 0.05 * H },
  ];
}

/** Left side points from `fromY` to `toY`, passing the anatomical knots in between. */
export function lowerSide(m: BodyMetrics, ease: number, fromY: number, toY: number, flare = 0): Pt[] {
  const H = m.H;
  const mids = [m.bustY, m.waistY, m.hipY, m.crotchY, m.kneeY].filter((y) => y > fromY + 0.03 * H && y < toY - 0.03 * H);
  const ys = [fromY, ...mids, toY];
  return ys.map((y) => ({
    x: m.cx - (widthAt(m, y) + ease + flare * ((y - fromY) / Math.max(1, toY - fromY)) ** 1.5),
    y,
  }));
}

export function torsoPath(m: BodyMetrics): string {
  const hem = m.crotchY + 0.012 * m.H;
  const left = [...upperSide(m, 0), ...lowerSide(m, 0, m.bustY, hem)];
  const right = left.map((q) => mirror(q, m.cx)).reverse();
  return `${moveCurve(left)}L${p(right[0])}${curve(right)}Z`;
}

export function neckPath(m: BodyMetrics): string {
  const { cx, H } = m;
  const left: Pt[] = [
    { x: cx - m.neckHalf, y: m.chinY - 0.014 * H },
    { x: cx - m.neckHalf * 1.04, y: m.shoulderY - 0.035 * H },
    { x: cx - m.neckHalf * 1.7, y: m.shoulderY + 0.004 * H },
  ];
  const right = left.map((q) => mirror(q, cx)).reverse();
  return `${moveCurve(left)}L${p(right[0])}${curve(right)}Z`;
}

export function headPath(m: BodyMetrics): string {
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;
  const top = cy - ry;
  const chin = cy + ry;
  return (
    `M${f(cx)} ${f(top)}` +
    `C${f(cx + rx * 0.62)} ${f(top)} ${f(cx + rx)} ${f(cy - ry * 0.62)} ${f(cx + rx)} ${f(cy - ry * 0.1)}` +
    `C${f(cx + rx)} ${f(cy + ry * 0.48)} ${f(cx + rx * 0.62)} ${f(cy + ry * 0.9)} ${f(cx)} ${f(chin)}` +
    `C${f(cx - rx * 0.62)} ${f(cy + ry * 0.9)} ${f(cx - rx)} ${f(cy + ry * 0.48)} ${f(cx - rx)} ${f(cy - ry * 0.1)}` +
    `C${f(cx - rx)} ${f(cy - ry * 0.62)} ${f(cx - rx * 0.62)} ${f(top)} ${f(cx)} ${f(top)}Z`
  );
}

/* ------------------------------------------------------------------ arms */

export interface ArmKnot extends Pt {
  w: number;
}

export function armKnots(m: BodyMetrics, side: -1 | 1): ArmKnot[] {
  const { H, cx } = m;
  const sx = cx + side * (m.shoulderHalf - 0.026 * H);
  const sy = m.shoulderY + 0.016 * H;
  const ex = cx + side * Math.max(m.shoulderHalf - 0.012 * H, m.waistHalf + 0.034 * H);
  const wx = cx + side * Math.max(m.shoulderHalf - 0.004 * H, m.hipHalf + 0.03 * H);
  return [
    { x: sx, y: sy, w: 0.031 * H },
    { x: ex, y: sy + 0.145 * H, w: 0.0255 * H },
    { x: wx, y: sy + 0.275 * H, w: 0.0185 * H },
    { x: wx + side * 0.012 * H, y: sy + 0.345 * H, w: 0.0185 * H },
  ];
}

/** Sample the arm centre line at t in [0, 3] (0 = shoulder, 1 = elbow, 2 = wrist, 3 = fingertips). */
export function armAt(k: ArmKnot[], t: number): ArmKnot {
  const i = Math.min(2, Math.floor(t));
  const u = t - i;
  const a = k[i];
  const b = k[i + 1];
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, w: a.w + (b.w - a.w) * u };
}

export interface ArmOpts {
  tEnd?: number;
  grow?: number;
  flare?: number;
  tip?: boolean;
}

export function armPath(m: BodyMetrics, side: -1 | 1, o: ArmOpts = {}): string {
  const { tEnd = 3, grow = 0, flare = 0, tip = false } = o;
  const k = armKnots(m, side);
  const ts: number[] = [];
  for (let t = 0; t < tEnd - 0.01; t += 0.5) ts.push(t);
  ts.push(tEnd);
  const at = ts.map((t, i) => {
    const a = armAt(k, t);
    return { ...a, w: a.w + grow + flare * (i / Math.max(1, ts.length - 1)) ** 2 };
  });
  const capY = k[0].y - 0.008 * m.H;
  const outer: Pt[] = [{ x: k[0].x + side * k[0].w * 0.55, y: capY }, ...at.map((a) => ({ x: a.x + side * a.w, y: a.y }))];
  const inner: Pt[] = at.map((a) => ({ x: a.x - side * a.w, y: a.y })).reverse();
  inner.push({ x: k[0].x - side * k[0].w * 0.55, y: capY });
  if (tip) {
    const last = at[at.length - 1];
    const tipPt = { x: last.x + side * 0.003 * m.H, y: last.y + 0.014 * m.H };
    return `${moveCurve([...outer, tipPt, ...inner])}Z`;
  }
  return `${moveCurve(outer)}L${p(inner[0])}${curve(inner)}Z`;
}

/* ------------------------------------------------------------------ legs */

interface LegKnot {
  y: number;
  c: number;
  w: number;
}

export function legKnots(m: BodyMetrics): LegKnot[] {
  const hh = m.hipHalf;
  const H = m.H;
  return [
    { y: m.hipY - 0.02 * H, c: hh * 0.5, w: hh * 0.5 },
    { y: m.crotchY + 0.05 * H, c: hh * 0.485, w: hh * 0.42 },
    { y: m.kneeY, c: hh * 0.45, w: Math.max(0.03 * H, hh * 0.29) },
    { y: m.calfY, c: hh * 0.43, w: Math.max(0.027 * H, hh * 0.27) },
    { y: m.ankleY, c: hh * 0.4, w: 0.02 * H },
    { y: m.footY - 0.02 * H, c: hh * 0.4, w: 0.0195 * H },
  ];
}

export function legAt(m: BodyMetrics, y: number): { c: number; w: number } {
  const k = legKnots(m);
  if (y <= k[0].y) return { c: k[0].c, w: k[0].w };
  for (let i = 0; i < k.length - 1; i++) {
    if (y <= k[i + 1].y) {
      const t = (y - k[i].y) / (k[i + 1].y - k[i].y);
      return { c: k[i].c + (k[i + 1].c - k[i].c) * t, w: k[i].w + (k[i + 1].w - k[i].w) * t };
    }
  }
  const l = k[k.length - 1];
  return { c: l.c, w: l.w };
}

export interface LegOpts {
  fromY?: number;
  toY?: number;
  grow?: number;
  flare?: number; // extra width at the hem
}

export function legPath(m: BodyMetrics, side: -1 | 1, o: LegOpts = {}): string {
  const fromY = o.fromY ?? m.hipY - 0.02 * m.H;
  const toY = o.toY ?? m.footY - 0.02 * m.H;
  const grow = o.grow ?? 0;
  const flare = o.flare ?? 0;
  const ys = [fromY, ...legKnots(m).map((k) => k.y).filter((y) => y > fromY + 0.025 * m.H && y < toY - 0.025 * m.H), toY];
  const rows = ys.map((y, i) => {
    const { c, w } = legAt(m, y);
    const g = grow + flare * ((y - fromY) / Math.max(1, toY - fromY)) ** 2;
    return { y, outer: m.cx + side * (c + w + g), inner: m.cx + side * Math.max(0.4, c - w - g * 0.6), first: i === 0 };
  });
  const outer = rows.map((r) => ({ x: r.outer, y: r.y }));
  const inner = rows.map((r) => ({ x: r.inner, y: r.y })).reverse();
  return `${moveCurve(outer)}L${p(inner[0])}${curve(inner)}Z`;
}

/** Foot silhouette (front view, toes turned slightly outward). */
export function footPoints(m: BodyMetrics, side: -1 | 1, grow = 0): Pt[] {
  const H = m.H;
  const { c, w } = legAt(m, m.footY - 0.02 * H);
  const outerX = m.cx + side * (c + w + grow);
  const innerX = m.cx + side * (c - w - grow * 0.6);
  const top = m.footY - 0.045 * H;
  const bottom = m.footY;
  const h = bottom - top;
  return [
    { x: outerX, y: top },
    { x: outerX + side * (0.008 * H + grow * 0.5), y: top + h * 0.45 },
    { x: outerX + side * (0.016 * H + grow), y: bottom - 0.01 * H },
    { x: (outerX + innerX) / 2 + side * (0.008 * H + grow * 0.5), y: bottom + grow * 0.2 },
    { x: innerX + side * 0.001 * H, y: bottom - 0.008 * H },
    { x: innerX, y: top + h * 0.5 },
    { x: innerX, y: top },
  ];
}

export function footPath(m: BodyMetrics, side: -1 | 1, grow = 0): string {
  return `${moveCurve(footPoints(m, side, grow))}Z`;
}

/* ------------------------------------------------------------------ misc */

export function figureLabel(p: BodyParams): string {
  // Round to whole inches first, then split, so e.g. 152 cm reads 5'0" rather than 4'12".
  const totalIn = Math.round(p.height_cm / 2.54);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn % 12;
  return `${Math.round(p.height_cm)} cm · ${ft}'${inch}"`;
}

export const mirrorPt = mirror;
export const pt = p;
