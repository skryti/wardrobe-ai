import type { ReactNode } from 'react';
import type { WardrobeItem } from '../../types';
import { needsBorder, shade } from '../../lib/utils';
import type { BodyMetrics } from '../../lib/body';
import {
  armKnots,
  armPath,
  curve,
  f,
  footPoints,
  footPath,
  legPath,
  lowerSide,
  mirrorPt,
  moveCurve,
  pt,
  upperSide,
  widthAt,
} from '../../lib/body';

export interface LayerOutfit {
  top: WardrobeItem | null;
  outerwear: WardrobeItem | null;
  bottom: WardrobeItem | null;
  footwear: WardrobeItem | null;
  accessories: WardrobeItem[];
}

interface Props {
  m: BodyMetrics;
  outfit: LayerOutfit;
  shadeId: string;
  /** Render only clothing (drawn before front hair) or only accessories (drawn after). */
  only: 'clothes' | 'accessories';
}

/* ------------------------------------------------------------------ primitives */

interface GarmentProps {
  paths: string[];
  fill: string;
  shadeId: string;
  children?: ReactNode;
}

/** Draws a unified silhouette: outline under, flat colour, soft light/shade overlay, then details. */
function Garment({ paths, fill, shadeId, children }: GarmentProps) {
  const outline = needsBorder(fill) ? '#C3C8D0' : shade(fill, -0.42);
  return (
    <g>
      <g fill={fill} stroke={outline} strokeWidth={2.4} strokeLinejoin="round">
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <g fill={fill}>
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <g fill={`url(#${shadeId})`}>
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      {children}
    </g>
  );
}

const detailColor = (fill: string): string => (needsBorder(fill) ? '#AEB4BE' : shade(fill, -0.32));

function Line({ d, color, w = 1.2, dash, opacity = 0.7 }: { d: string; color: string; w?: number; dash?: string; opacity?: number }) {
  return <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={dash} opacity={opacity} />;
}

/* ------------------------------------------------------------------ tops */

type NeckKind = 'crew' | 'v' | 'hood';
type SleeveKind = 'short' | 'long';

interface TopSpec {
  sleeve: SleeveKind;
  ease: number;
  hem: number; // fraction of H below hipY
  flare: number;
  neck: NeckKind;
  collar: boolean;
  placket: 'full' | 'half' | 'none';
  hood: boolean;
  rib: boolean;
  longLine?: 'kurta' | 'dress';
}

function topSpec(type: string): TopSpec {
  const t = type.toLowerCase();
  const base: TopSpec = { sleeve: 'short', ease: 5, hem: 0.045, flare: 1, neck: 'crew', collar: false, placket: 'none', hood: false, rib: false };
  if (t.includes('dress')) return { ...base, sleeve: 'short', ease: 3, hem: 0.26, flare: 26, longLine: 'dress' };
  if (t.includes('kurta')) return { ...base, sleeve: 'long', ease: 6, hem: 0.21, flare: 10, neck: 'v', placket: 'half', longLine: 'kurta' };
  if (t.includes('hood')) return { ...base, sleeve: 'long', ease: 8, hem: 0.075, flare: 4, hood: true, rib: true };
  if (t.includes('sweat') || t.includes('sweater')) return { ...base, sleeve: 'long', ease: 9, hem: 0.07, flare: 3, rib: true };
  if (t.includes('polo')) return { ...base, neck: 'v', collar: true, placket: 'half', hem: 0.05 };
  if (t.includes('t-shirt') || t.includes('tee')) return base;
  if (t.includes('shirt') || t.includes('overshirt')) return { ...base, sleeve: 'long', neck: 'v', collar: true, placket: 'full', hem: 0.06, ease: 6 };
  if (t.includes('jacket') || t.includes('blazer')) return { ...base, sleeve: 'long', ease: 9, hem: 0.07, neck: 'v', collar: true, placket: 'full' };
  return base;
}

function tunicPath(m: BodyMetrics, s: TopSpec): { d: string; hemY: number } {
  const H = m.H;
  const hemY = m.hipY + s.hem * H;
  const left = [...upperSide(m, s.ease), ...lowerSide(m, s.ease, m.bustY, hemY, s.flare)];
  const right = left.map((q) => mirrorPt(q, m.cx)).reverse();
  const y0 = m.shoulderY - 0.016 * H;
  let neck: string;
  if (s.neck === 'v') neck = `L${f(m.cx)} ${f(y0 + 0.06 * H)}L${pt(left[0])}`;
  else if (s.neck === 'hood') neck = `Q${f(m.cx)} ${f(y0 + 0.08 * H)} ${pt(left[0])}`;
  else neck = `Q${f(m.cx)} ${f(y0 + 0.062 * H)} ${pt(left[0])}`;
  const d = `${moveCurve(left)}Q${f(m.cx)} ${f(hemY + 0.014 * H)} ${pt(right[0])}${curve(right)}${neck}Z`;
  return { d, hemY };
}

function sleevePaths(m: BodyMetrics, s: TopSpec, extraEase = 0): string[] {
  const g = s.ease * 0.3 + 0.8 + extraEase;
  const tEnd = s.sleeve === 'short' ? 1.2 : 2.05;
  const flare = s.sleeve === 'short' ? 2.5 : 1.5;
  return [armPath(m, -1, { tEnd, grow: g, flare }), armPath(m, 1, { tEnd, grow: g, flare })];
}

function TopLayer({ m, item, shadeId }: { m: BodyMetrics; item: WardrobeItem; shadeId: string }) {
  const s = topSpec(item.type);
  const H = m.H;
  const { d, hemY } = tunicPath(m, s);
  const col = item.color_hex;
  const dc = detailColor(col);
  const paths = [d, ...sleevePaths(m, s)];
  const hood = s.hood ? hoodPath(m) : null;
  const nh = m.neckHalf;
  const y0 = m.shoulderY - 0.016 * H;
  const bodyHalf = (y: number) => widthAt(m, y) + s.ease;
  const buttons: number[] = [];
  if (s.placket !== 'none') {
    const end = s.placket === 'full' ? hemY - 0.02 * H : m.waistY - 0.02 * H;
    const start = y0 + 0.075 * H;
    const n = Math.max(2, Math.round((end - start) / (0.07 * H)));
    for (let i = 0; i <= n; i++) buttons.push(start + ((end - start) * i) / n);
  }
  const kl = armKnots(m, -1);
  const kr = armKnots(m, 1);
  return (
    <g>
      {hood && (
        <Garment paths={[hood]} fill={shade(col, -0.08)} shadeId={shadeId}>
          <Line d={`M${f(m.cx - nh * 1.5)} ${f(y0 + 0.01 * H)}Q${f(m.cx)} ${f(y0 + 0.05 * H)} ${f(m.cx + nh * 1.5)} ${f(y0 + 0.01 * H)}`} color={shade(col, -0.45)} w={2.2} opacity={0.35} />
        </Garment>
      )}
      <Garment paths={paths} fill={col} shadeId={shadeId}>
        {/* drape folds */}
        <Line d={`M${f(m.cx - m.bustHalf * 0.62)} ${f(m.bustY + 0.03 * H)}Q${f(m.cx - m.waistHalf * 0.45)} ${f(m.waistY)} ${f(m.cx - bodyHalf(hemY - 0.03 * H) * 0.7)} ${f(hemY - 0.025 * H)}`} color={dc} opacity={0.35} />
        <Line d={`M${f(m.cx + m.bustHalf * 0.62)} ${f(m.bustY + 0.03 * H)}Q${f(m.cx + m.waistHalf * 0.45)} ${f(m.waistY)} ${f(m.cx + bodyHalf(hemY - 0.03 * H) * 0.7)} ${f(hemY - 0.025 * H)}`} color={dc} opacity={0.35} />
        <Line d={`M${f(m.cx - m.waistHalf * 0.2)} ${f(m.waistY + 0.04 * H)}q${f(m.waistHalf * 0.2)} ${f(0.012 * H)} ${f(m.waistHalf * 0.5)} ${f(0.004 * H)}`} color={dc} opacity={0.25} />
        {/* sleeve elbow creases for long sleeves */}
        {s.sleeve === 'long' && (
          <>
            <Line d={`M${f(kl[1].x - kl[1].w)} ${f(kl[1].y)}q${f(kl[1].w)} ${f(0.012 * H)} ${f(kl[1].w * 2)} 0`} color={dc} opacity={0.4} />
            <Line d={`M${f(kr[1].x - kr[1].w)} ${f(kr[1].y)}q${f(kr[1].w)} ${f(0.012 * H)} ${f(kr[1].w * 2)} 0`} color={dc} opacity={0.4} />
          </>
        )}
        {/* armhole seams */}
        <Line d={`M${f(m.cx - m.shoulderHalf * 0.86)} ${f(m.shoulderY + 0.012 * H)}Q${f(m.cx - m.shoulderHalf * 0.82)} ${f(m.shoulderY + 0.07 * H)} ${f(m.cx - m.bustHalf - s.ease * 0.7)} ${f(m.bustY + 0.01 * H)}`} color={dc} opacity={0.35} />
        <Line d={`M${f(m.cx + m.shoulderHalf * 0.86)} ${f(m.shoulderY + 0.012 * H)}Q${f(m.cx + m.shoulderHalf * 0.82)} ${f(m.shoulderY + 0.07 * H)} ${f(m.cx + m.bustHalf + s.ease * 0.7)} ${f(m.bustY + 0.01 * H)}`} color={dc} opacity={0.35} />
        {s.neck === 'crew' && (
          <Line d={`M${f(m.cx - nh * 1.2)} ${f(y0)}Q${f(m.cx)} ${f(y0 + 0.062 * H)} ${f(m.cx + nh * 1.2)} ${f(y0)}`} color={dc} w={2.4} opacity={0.5} />
        )}
        {s.rib && (
          <Line d={`M${f(m.cx - bodyHalf(hemY) + 1)} ${f(hemY - 0.018 * H)}Q${f(m.cx)} ${f(hemY - 0.004 * H)} ${f(m.cx + bodyHalf(hemY) - 1)} ${f(hemY - 0.018 * H)}`} color={dc} w={1.4} opacity={0.55} />
        )}
        {s.hood && (
          <>
            <Line d={`M${f(m.cx - nh * 0.55)} ${f(y0 + 0.05 * H)}l0 ${f(0.09 * H)}`} color={shade(col, -0.5)} w={1.6} opacity={0.8} />
            <Line d={`M${f(m.cx + nh * 0.55)} ${f(y0 + 0.05 * H)}l0 ${f(0.09 * H)}`} color={shade(col, -0.5)} w={1.6} opacity={0.8} />
            <path
              d={`M${f(m.cx - m.hipHalf * 0.55)} ${f(m.hipY - 0.02 * H)}L${f(m.cx + m.hipHalf * 0.55)} ${f(m.hipY - 0.02 * H)}L${f(m.cx + m.hipHalf * 0.68)} ${f(hemY - 0.025 * H)}L${f(m.cx - m.hipHalf * 0.68)} ${f(hemY - 0.025 * H)}Z`}
              fill="none"
              stroke={dc}
              strokeWidth={1.2}
              opacity={0.6}
              strokeLinejoin="round"
            />
          </>
        )}
        {s.longLine === 'kurta' && (
          <Line d={`M${f(m.cx - bodyHalf(hemY))} ${f(hemY - 0.06 * H)}l${f(bodyHalf(hemY) * 0.14)} ${f(0.06 * H)}M${f(m.cx + bodyHalf(hemY))} ${f(hemY - 0.06 * H)}l${f(-bodyHalf(hemY) * 0.14)} ${f(0.06 * H)}`} color={dc} opacity={0.45} />
        )}
        {s.placket !== 'none' && (
          <>
            <Line d={`M${f(m.cx)} ${f(y0 + 0.06 * H)}L${f(m.cx)} ${f(buttons[buttons.length - 1] + 0.015 * H)}`} color={dc} w={1.3} opacity={0.65} />
            {buttons.map((y, i) => (
              <circle key={i} cx={m.cx + 2.6} cy={y} r={1.5} fill={needsBorder(col) ? '#D8DCE2' : shade(col, 0.22)} stroke={dc} strokeWidth={0.6} />
            ))}
          </>
        )}
        {s.collar && (
          <g fill={shade(col, needsBorder(col) ? -0.02 : 0.06)} stroke={needsBorder(col) ? '#C3C8D0' : shade(col, -0.42)} strokeWidth={1.2} strokeLinejoin="round">
            <path d={`M${f(m.cx - nh * 1.35)} ${f(y0 - 0.006 * H)}L${f(m.cx - nh * 0.1)} ${f(y0 + 0.068 * H)}L${f(m.cx - nh * 2.0)} ${f(y0 + 0.05 * H)}Z`} />
            <path d={`M${f(m.cx + nh * 1.35)} ${f(y0 - 0.006 * H)}L${f(m.cx + nh * 0.1)} ${f(y0 + 0.068 * H)}L${f(m.cx + nh * 2.0)} ${f(y0 + 0.05 * H)}Z`} />
          </g>
        )}
      </Garment>
    </g>
  );
}

function hoodPath(m: BodyMetrics): string {
  const { cx, H } = m;
  const y = m.shoulderY - 0.018 * H;
  const nh = m.neckHalf;
  return (
    `M${f(cx - nh * 2.4)} ${f(y + 0.028 * H)}` +
    `C${f(cx - nh * 3.0)} ${f(y - 0.004 * H)} ${f(cx - nh * 1.9)} ${f(y - 0.02 * H)} ${f(cx)} ${f(y - 0.02 * H)}` +
    `C${f(cx + nh * 1.9)} ${f(y - 0.02 * H)} ${f(cx + nh * 3.0)} ${f(y - 0.004 * H)} ${f(cx + nh * 2.4)} ${f(y + 0.028 * H)}Z`
  );
}

/** Open-front outer layer (jacket / blazer / overshirt / zip hoodie) with panels and long sleeves. */
function OuterLayer({ m, item, shadeId }: { m: BodyMetrics; item: WardrobeItem; shadeId: string }) {
  const t = item.type.toLowerCase();
  const isBlazer = t.includes('blazer');
  const isHood = t.includes('hood');
  const isKnit = t.includes('sweat') || t.includes('sweater');
  const s: TopSpec = {
    sleeve: 'long',
    ease: isBlazer ? 7 : 10,
    hem: isBlazer ? 0.095 : isKnit ? 0.075 : 0.07,
    flare: 3,
    neck: 'v',
    collar: false,
    placket: 'none',
    hood: isHood,
    rib: isKnit || t.includes('bomber') || item.name.toLowerCase().includes('bomber'),
  };
  const H = m.H;
  const hemY = m.hipY + s.hem * H;
  const col = item.color_hex;
  const dc = detailColor(col);
  const left = [...upperSide(m, s.ease), ...lowerSide(m, s.ease, m.bustY, hemY, s.flare)];
  const gapHem = (isBlazer ? 0.026 : 0.04) * H;
  const gapTop = m.neckHalf * 1.05;
  const dipY = m.shoulderY + (isBlazer ? 0.115 : 0.085) * H;
  const panel = (sign: -1 | 1): string => {
    const pts = left.map((q) => (sign === -1 ? q : mirrorPt(q, m.cx)));
    const hemPt = { x: m.cx + sign * gapHem, y: hemY };
    const topPt = { x: m.cx + sign * gapTop, y: dipY };
    return `${moveCurve(pts)}L${pt(hemPt)}L${pt(topPt)}Z`;
  };
  const paths = [panel(-1), panel(1), ...sleevePaths(m, s, 1)];
  const y0 = m.shoulderY - 0.016 * H;
  const nh = m.neckHalf;
  const hood = isHood ? hoodPath(m) : null;
  const light = shade(col, needsBorder(col) ? -0.04 : 0.1);
  const edge = needsBorder(col) ? '#C3C8D0' : shade(col, -0.42);
  return (
    <g>
      {hood && <Garment paths={[hood]} fill={shade(col, -0.1)} shadeId={shadeId} />}
      <Garment paths={paths} fill={col} shadeId={shadeId}>
        {/* front edges */}
        <Line d={`M${f(m.cx - gapHem)} ${f(hemY)}L${f(m.cx - gapTop)} ${f(dipY)}M${f(m.cx + gapHem)} ${f(hemY)}L${f(m.cx + gapTop)} ${f(dipY)}`} color={edge} w={1.4} opacity={0.9} />
        {/* lapels / collar */}
        <g fill={light} stroke={edge} strokeWidth={1.2} strokeLinejoin="round">
          <path d={`M${f(m.cx - nh * 1.3)} ${f(y0 - 0.008 * H)}L${f(m.cx - gapTop)} ${f(dipY)}L${f(m.cx - nh * (isBlazer ? 3.4 : 2.7))} ${f(y0 + 0.07 * H)}Z`} />
          <path d={`M${f(m.cx + nh * 1.3)} ${f(y0 - 0.008 * H)}L${f(m.cx + gapTop)} ${f(dipY)}L${f(m.cx + nh * (isBlazer ? 3.4 : 2.7))} ${f(y0 + 0.07 * H)}Z`} />
        </g>
        {/* pockets */}
        <Line d={`M${f(m.cx - m.hipHalf * 0.86)} ${f(m.hipY - 0.012 * H)}l${f(m.hipHalf * 0.4)} ${f(0.004 * H)}M${f(m.cx + m.hipHalf * 0.46)} ${f(m.hipY - 0.008 * H)}l${f(m.hipHalf * 0.4)} ${f(-0.004 * H)}`} color={dc} w={1.4} opacity={0.6} />
        {s.rib && (
          <>
            <Line d={`M${f(m.cx - gapHem - 6)} ${f(hemY - 0.016 * H)}L${f(m.cx - widthAt(m, hemY) - s.ease + 1)} ${f(hemY - 0.016 * H)}`} color={dc} w={1.4} opacity={0.55} />
            <Line d={`M${f(m.cx + gapHem + 6)} ${f(hemY - 0.016 * H)}L${f(m.cx + widthAt(m, hemY) + s.ease - 1)} ${f(hemY - 0.016 * H)}`} color={dc} w={1.4} opacity={0.55} />
          </>
        )}
        {/* folds */}
        <Line d={`M${f(m.cx - m.bustHalf * 0.5)} ${f(m.bustY + 0.03 * H)}Q${f(m.cx - m.waistHalf * 0.6)} ${f(m.waistY)} ${f(m.cx - m.hipHalf * 0.55)} ${f(hemY - 0.03 * H)}`} color={dc} opacity={0.3} />
        <Line d={`M${f(m.cx + m.bustHalf * 0.5)} ${f(m.bustY + 0.03 * H)}Q${f(m.cx + m.waistHalf * 0.6)} ${f(m.waistY)} ${f(m.cx + m.hipHalf * 0.55)} ${f(hemY - 0.03 * H)}`} color={dc} opacity={0.3} />
        {[-1, 1].map((side) => {
          const k = armKnots(m, side as -1 | 1)[1];
          return <Line key={side} d={`M${f(k.x - k.w * 1.1)} ${f(k.y)}q${f(k.w * 1.1)} ${f(0.014 * H)} ${f(k.w * 2.2)} 0`} color={dc} opacity={0.45} />;
        })}
      </Garment>
    </g>
  );
}

/* ------------------------------------------------------------------ bottoms */

function BottomLayer({ m, item, shadeId }: { m: BodyMetrics; item: WardrobeItem; shadeId: string }) {
  const t = item.type.toLowerCase();
  const H = m.H;
  const col = item.color_hex;
  const dc = detailColor(col);
  const yTop = m.waistY - 0.012 * H;
  const isSkirt = t.includes('skirt');
  const isShorts = t.includes('short');
  const isJoggers = t.includes('jogger');
  const isJeans = t.includes('jean') || t.includes('denim');
  const isCargo = t.includes('cargo');
  const hipEnd = m.crotchY + 0.012 * H;
  const waistLine = `M${f(m.cx - m.waistHalf - 2)} ${f(yTop + 0.016 * H)}Q${f(m.cx)} ${f(yTop + 0.024 * H)} ${f(m.cx + m.waistHalf + 2)} ${f(yTop + 0.016 * H)}`;

  if (isSkirt) {
    const hemY = m.kneeY + 0.015 * H;
    const left = lowerSide(m, 2, yTop, hemY, 0.07 * H);
    const right = left.map((q) => mirrorPt(q, m.cx)).reverse();
    const d = `${moveCurve(left)}Q${f(m.cx)} ${f(hemY + 0.016 * H)} ${pt(right[0])}${curve(right)}Z`;
    return (
      <Garment paths={[d]} fill={col} shadeId={shadeId}>
        <Line d={waistLine} color={dc} w={1.4} />
        {[-0.5, -0.18, 0.18, 0.5].map((k, i) => (
          <Line key={i} d={`M${f(m.cx + k * m.hipHalf * 0.8)} ${f(m.hipY)}Q${f(m.cx + k * m.hipHalf * 1.1)} ${f((m.hipY + hemY) / 2)} ${f(m.cx + k * m.hipHalf * 1.5)} ${f(hemY - 0.004 * H)}`} color={dc} opacity={0.3} />
        ))}
      </Garment>
    );
  }

  const yokeL = lowerSide(m, isShorts ? 3 : 2.2, yTop, hipEnd);
  const yokeR = yokeL.map((q) => mirrorPt(q, m.cx)).reverse();
  const yoke = `${moveCurve(yokeL)}L${pt(yokeR[0])}${curve(yokeR)}Z`;
  const grow = isShorts ? 4.5 : isJoggers ? 3.2 : isCargo ? 4 : t.includes('chino') ? 2.2 : 2.6;
  const toY = isShorts ? m.kneeY - 0.035 * H : isJoggers ? m.ankleY - 0.01 * H : isJeans ? m.footY - 0.045 * H : m.ankleY + 0.02 * H;
  const flare = isShorts ? 3 : isJoggers ? -1 : t.includes('trouser') ? 2.5 : isJeans ? 1 : 0.5;
  const legs = [legPath(m, -1, { toY, grow, flare }), legPath(m, 1, { toY, grow, flare })];
  const stitch = isJeans ? shade(col, 0.28) : dc;
  return (
    <Garment paths={[yoke, ...legs]} fill={col} shadeId={shadeId}>
      <Line d={waistLine} color={dc} w={isJeans ? 1.6 : 1.4} opacity={0.75} />
      <Line d={`M${f(m.cx)} ${f(yTop + 0.018 * H)}L${f(m.cx)} ${f(m.crotchY + 0.005 * H)}`} color={dc} w={1.2} opacity={0.7} />
      {[-1, 1].map((sd) => (
        <g key={sd}>
          <Line
            d={`M${f(m.cx + sd * m.waistHalf * 0.78)} ${f(yTop + 0.018 * H)}Q${f(m.cx + sd * m.hipHalf * 0.72)} ${f(m.hipY - 0.01 * H)} ${f(m.cx + sd * m.hipHalf * 0.88)} ${f(m.hipY + 0.045 * H)}`}
            color={stitch}
            dash={isJeans ? '2.4 2' : undefined}
            opacity={0.65}
          />
          {/* knee crease */}
          <Line d={`M${f(m.cx + sd * (m.hipHalf * 0.1))} ${f(m.kneeY - 0.012 * H)}q${f(sd * m.hipHalf * 0.22)} ${f(0.012 * H)} ${f(sd * m.hipHalf * 0.5)} 0`} color={dc} opacity={0.3} />
          {!isShorts && !isJeans && !isJoggers && (
            <Line d={`M${f(m.cx + sd * m.hipHalf * 0.5)} ${f(m.crotchY + 0.06 * H)}L${f(m.cx + sd * m.hipHalf * 0.4)} ${f(toY - 0.02 * H)}`} color={dc} w={1} opacity={0.35} />
          )}
          {isCargo && (
            <rect
              x={sd === -1 ? m.cx - m.hipHalf * 1.02 - 2 : m.cx + m.hipHalf * 0.58}
              y={m.crotchY + 0.06 * H}
              width={m.hipHalf * 0.5}
              height={0.05 * H}
              rx={1.5}
              fill="none"
              stroke={dc}
              strokeWidth={1.1}
              opacity={0.6}
            />
          )}
          {isJoggers && (
            <Line
              d={`M${f(m.cx + sd * (m.hipHalf * 0.4 - 7))} ${f(toY - 0.016 * H)}q${f(sd * 7)} ${f(0.01 * H)} ${f(sd * 14)} 0`}
              color={dc}
              w={1.6}
              opacity={0.6}
            />
          )}
        </g>
      ))}
    </Garment>
  );
}

/* ------------------------------------------------------------------ footwear */

function FootwearLayer({ m, item, shadeId }: { m: BodyMetrics; item: WardrobeItem; shadeId: string }) {
  const t = item.type.toLowerCase();
  const H = m.H;
  const col = item.color_hex;
  const dc = detailColor(col);
  const isBoot = t.includes('boot');
  const isSandal = t.includes('sandal');
  const isSneaker = t.includes('sneaker') || t.includes('trainer');
  const sole = isSneaker ? '#F3F1EC' : '#1E1B19';
  const soleOutline = isSneaker ? '#C8CCD3' : '#0F0D0C';
  const sides: (-1 | 1)[] = [-1, 1];

  if (isSandal) {
    return (
      <g>
        {sides.map((sd) => {
          const fp = footPoints(m, sd, 0);
          return (
            <g key={sd} fill="none" strokeLinecap="round">
              <path d={moveCurve([fp[2], fp[3], fp[4]])} stroke={soleOutline} strokeWidth={4.2} />
              <path d={moveCurve([fp[2], fp[3], fp[4]])} stroke={col} strokeWidth={2.6} />
              <path d={`M${pt(fp[1])}L${pt(fp[5])}`} stroke={col} strokeWidth={2.2} />
              <path d={`M${pt(fp[0])}L${pt(fp[6])}`} stroke={col} strokeWidth={2.2} />
            </g>
          );
        })}
      </g>
    );
  }

  return (
    <g>
      {sides.map((sd) => {
        const fp = footPoints(m, sd, 2.4);
        const shaft = isBoot
          ? legPath(m, sd, { fromY: m.kneeY + 0.115 * H, toY: m.footY - 0.02 * H, grow: 3 })
          : legPath(m, sd, { fromY: m.footY - 0.072 * H, toY: m.footY - 0.02 * H, grow: 2.4 });
        const soleCurve = moveCurve([fp[1], fp[2], fp[3], fp[4], fp[5]]);
        return (
          <g key={sd}>
            <Garment paths={[footPath(m, sd, 2.4), shaft]} fill={col} shadeId={shadeId}>
              {isSneaker && (
                <>
                  {[0, 1, 2].map((i) => (
                    <Line
                      key={i}
                      d={`M${f(fp[0].x + (fp[6].x - fp[0].x) * 0.2)} ${f(m.footY - 0.062 * H + i * 0.008 * H)}L${f(fp[0].x + (fp[6].x - fp[0].x) * 0.8)} ${f(m.footY - 0.062 * H + i * 0.008 * H)}`}
                      color={dc}
                      w={1.1}
                      opacity={0.7}
                    />
                  ))}
                </>
              )}
              {isBoot && (
                <Line
                  d={`M${f(m.cx + sd * 4)} ${f(m.kneeY + 0.13 * H)}L${f(m.cx + sd * (m.hipHalf * 0.9))} ${f(m.kneeY + 0.13 * H)}`}
                  color={dc}
                  w={1.4}
                  opacity={0.6}
                />
              )}
              {!isSneaker && !isBoot && (
                <Line d={`M${pt(fp[1])}Q${f(fp[3].x)} ${f(fp[1].y + 5)} ${pt(fp[5])}`} color={dc} w={1.2} opacity={0.55} />
              )}
            </Garment>
            <path d={soleCurve} fill="none" stroke={soleOutline} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
            <path d={soleCurve} fill="none" stroke={sole} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------------ accessories */

function AccessoryLayer({ m, item, topEase, shadeId }: { m: BodyMetrics; item: WardrobeItem; topEase: number; shadeId: string }) {
  const t = item.type.toLowerCase();
  const H = m.H;
  const col = item.color_hex;
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;

  if (t.includes('sun') || t.includes('glass')) {
    const dark = t.includes('sun');
    const lw = rx * 0.7;
    const lh = ry * 0.27;
    const ey = cy + ry * 0.06;
    const frame = needsBorder(col) ? '#9CA3AF' : col;
    return (
      <g>
        {[-1, 1].map((sd) => (
          <g key={sd}>
            <rect
              x={cx + sd * rx * 0.44 - lw / 2}
              y={ey - lh / 2}
              width={lw}
              height={lh}
              rx={lh * (t.includes('round') || item.name.toLowerCase().includes('round') ? 0.5 : 0.28)}
              fill={dark ? '#1B2230' : 'rgba(255,255,255,0.25)'}
              fillOpacity={dark ? 0.88 : 1}
              stroke={frame}
              strokeWidth={dark ? 2 : 1.8}
            />
            {dark && (
              <path
                d={`M${f(cx + sd * rx * 0.44 - lw * 0.28)} ${f(ey - lh * 0.22)}l${f(lw * 0.22)} ${f(-lh * 0.12)}`}
                stroke="#fff"
                strokeOpacity={0.5}
                strokeWidth={1.3}
                strokeLinecap="round"
              />
            )}
            <path d={`M${f(cx + sd * (rx * 0.44 + lw / 2))} ${f(ey - lh * 0.2)}L${f(cx + sd * rx * 1.04)} ${f(ey - lh * 0.1)}`} stroke={frame} strokeWidth={1.6} strokeLinecap="round" />
          </g>
        ))}
        <path d={`M${f(cx - rx * 0.44 + lw / 2)} ${f(ey - lh * 0.15)}Q${f(cx)} ${f(ey - lh * 0.55)} ${f(cx + rx * 0.44 - lw / 2)} ${f(ey - lh * 0.15)}`} fill="none" stroke={frame} strokeWidth={1.8} />
      </g>
    );
  }

  if (t.includes('watch')) {
    const k = armKnots(m, -1)[2];
    const w = k.w + 2.2;
    const h = 0.02 * H;
    const strap = needsBorder(col) ? '#9CA3AF' : shade(col, -0.2);
    return (
      <g>
        <rect x={k.x - w} y={k.y - h * 0.5} width={w * 2} height={h} rx={2.5} fill={col} stroke={shade(strap, -0.3)} strokeWidth={1} />
        <circle cx={k.x} cy={k.y} r={w * 0.62} fill="#F7F7F5" stroke={shade(col, -0.35)} strokeWidth={1.4} />
        <path d={`M${f(k.x)} ${f(k.y)}l0 ${f(-w * 0.38)}M${f(k.x)} ${f(k.y)}l${f(w * 0.26)} ${f(w * 0.14)}`} stroke="#374151" strokeWidth={1} strokeLinecap="round" />
      </g>
    );
  }

  if (t.includes('belt')) {
    const y = m.waistY + 0.002 * H;
    const hw = widthAt(m, y) + topEase * 0.9 + 3;
    const bh = 0.016 * H;
    return (
      <g>
        <rect x={cx - hw} y={y - bh / 2} width={hw * 2} height={bh} rx={2} fill={col} stroke={shade(col, -0.4)} strokeWidth={1.1} />
        <rect x={cx - 5} y={y - bh / 2 - 1.2} width={10} height={bh + 2.4} rx={2} fill="none" stroke="#D1D5DB" strokeWidth={2} />
        <rect x={cx - 5} y={y - bh / 2 - 1.2} width={10} height={bh + 2.4} rx={2} fill="none" stroke="#9CA3AF" strokeWidth={0.7} />
      </g>
    );
  }

  if (t.includes('bag') || t.includes('backpack') || t.includes('pack')) {
    const sx = cx + m.shoulderHalf * 0.55;
    const sy = m.shoulderY - 0.004 * H;
    const bx = cx - m.hipHalf - 0.026 * H;
    const by = m.hipY + 0.012 * H;
    const bw = 0.085 * H;
    const bh = 0.07 * H;
    const strap = shade(col, 0.1);
    return (
      <g>
        <path d={`M${f(sx)} ${f(sy)}Q${f(cx - m.waistHalf * 0.2)} ${f(m.waistY - 0.03 * H)} ${f(bx + bw * 0.5)} ${f(by)}`} fill="none" stroke={shade(col, -0.4)} strokeWidth={5.4} strokeLinecap="round" />
        <path d={`M${f(sx)} ${f(sy)}Q${f(cx - m.waistHalf * 0.2)} ${f(m.waistY - 0.03 * H)} ${f(bx + bw * 0.5)} ${f(by)}`} fill="none" stroke={strap} strokeWidth={3.6} strokeLinecap="round" />
        <Garment paths={[`M${f(bx)} ${f(by + 6)}Q${f(bx)} ${f(by)} ${f(bx + 6)} ${f(by)}L${f(bx + bw - 6)} ${f(by)}Q${f(bx + bw)} ${f(by)} ${f(bx + bw)} ${f(by + 6)}L${f(bx + bw)} ${f(by + bh - 6)}Q${f(bx + bw)} ${f(by + bh)} ${f(bx + bw - 6)} ${f(by + bh)}L${f(bx + 6)} ${f(by + bh)}Q${f(bx)} ${f(by + bh)} ${f(bx)} ${f(by + bh - 6)}Z`]} fill={col} shadeId={shadeId}>
          <Line d={`M${f(bx + 2)} ${f(by + bh * 0.34)}L${f(bx + bw - 2)} ${f(by + bh * 0.34)}`} color={detailColor(col)} w={1.2} />
          <circle cx={bx + bw / 2} cy={by + bh * 0.34} r={2} fill={needsBorder(col) ? '#9CA3AF' : shade(col, 0.4)} />
        </Garment>
      </g>
    );
  }

  if (t.includes('cap') || t.includes('hat')) {
    const brimY = cy - ry * 0.52;
    const d =
      `M${f(cx - rx * 1.08)} ${f(brimY + ry * 0.1)}C${f(cx - rx * 1.12)} ${f(cy - ry * 1.4)} ${f(cx + rx * 1.12)} ${f(cy - ry * 1.4)} ${f(cx + rx * 1.08)} ${f(brimY + ry * 0.1)}` +
      `Q${f(cx)} ${f(brimY - ry * 0.08)} ${f(cx - rx * 1.08)} ${f(brimY + ry * 0.1)}Z`;
    const brim = `M${f(cx - rx * 1.0)} ${f(brimY + ry * 0.06)}Q${f(cx)} ${f(brimY + ry * 0.4)} ${f(cx + rx * 1.0)} ${f(brimY + ry * 0.06)}Q${f(cx)} ${f(brimY - ry * 0.02)} ${f(cx - rx * 1.0)} ${f(brimY + ry * 0.06)}Z`;
    return <Garment paths={[d, brim]} fill={col} shadeId={shadeId} />;
  }

  if (t.includes('scarf')) {
    const y = m.shoulderY - 0.022 * H;
    const nh = m.neckHalf;
    const d = `M${f(cx - nh * 2.1)} ${f(y - 0.004 * H)}Q${f(cx)} ${f(y + 0.05 * H)} ${f(cx + nh * 2.1)} ${f(y - 0.004 * H)}L${f(cx + nh * 2.3)} ${f(y + 0.026 * H)}Q${f(cx)} ${f(y + 0.07 * H)} ${f(cx - nh * 2.3)} ${f(y + 0.026 * H)}Z`;
    const tail = `M${f(cx + nh * 0.4)} ${f(y + 0.04 * H)}l${f(nh * 1.2)} ${f(0.09 * H)}l${f(-nh * 1.1)} ${f(0.01 * H)}l${f(-nh * 0.5)} ${f(-0.07 * H)}Z`;
    return <Garment paths={[d, tail]} fill={col} shadeId={shadeId} />;
  }

  if (t.includes('jewel') || t.includes('neck') || t.includes('chain')) {
    const y = m.shoulderY - 0.02 * H;
    return (
      <g>
        <path d={`M${f(cx - m.neckHalf * 1.1)} ${f(y)}Q${f(cx)} ${f(y + 0.07 * H)} ${f(cx + m.neckHalf * 1.1)} ${f(y)}`} fill="none" stroke={col} strokeWidth={1.6} />
        <circle cx={cx} cy={y + 0.035 * H} r={3} fill={col} stroke={shade(col, -0.35)} strokeWidth={0.8} />
      </g>
    );
  }

  return null;
}

/* ------------------------------------------------------------------ composition */

const isBelt = (a: WardrobeItem): boolean => a.type.toLowerCase().includes('belt');

export default function GarmentLayers({ m, outfit, shadeId, only }: Props) {
  const topEase = outfit.outerwear ? 10 : outfit.top ? topSpec(outfit.top.type).ease : 4;
  const accessories = outfit.accessories.slice(0, 3);
  if (only === 'accessories') {
    return (
      <g>
        {accessories.filter((a) => !isBelt(a)).map((a) => (
          <AccessoryLayer key={a.id} m={m} item={a} topEase={topEase} shadeId={shadeId} />
        ))}
      </g>
    );
  }
  return (
    <g>
      {outfit.bottom && <BottomLayer m={m} item={outfit.bottom} shadeId={shadeId} />}
      {outfit.footwear && <FootwearLayer m={m} item={outfit.footwear} shadeId={shadeId} />}
      {outfit.top && <TopLayer m={m} item={outfit.top} shadeId={shadeId} />}
      {accessories.filter(isBelt).map((a) => (
        <AccessoryLayer key={a.id} m={m} item={a} topEase={topEase} shadeId={shadeId} />
      ))}
      {outfit.outerwear && <OuterLayer m={m} item={outfit.outerwear} shadeId={shadeId} />}
    </g>
  );
}
