import { useId } from 'react';
import { cn, shade } from '../../lib/utils';
import type { BodyMetrics } from '../../lib/body';
import { armKnots, armPath, f, footPath, headPath, legPath, neckPath, torsoPath, VIEW_H, VIEW_W } from '../../lib/body';
import { Ears, Face, HairBack, HairFront } from './avatars';
import type { FigureLook } from './avatars';
import GarmentLayers from './GarmentLayers';
import type { LayerOutfit } from './GarmentLayers';

interface Props {
  m: BodyMetrics;
  look: FigureLook;
  outfit?: LayerOutfit;
  /** e.g. "172 cm · 5'8\"" — draws a thin height ruler beside the figure. */
  heightLabel?: string;
  /** Override the viewBox (used for head-and-shoulders portrait crops). */
  viewBox?: string;
  floor?: boolean;
  className?: string;
  title?: string;
}

const EMPTY: LayerOutfit = { top: null, outerwear: null, bottom: null, footwear: null, accessories: [] };

/** The full-body, privacy-safe figure with garment layers. All geometry derives from `m`. */
export default function BodyFigure({ m, look, outfit = EMPTY, heightLabel, viewBox, floor = true, className, title }: Props) {
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const skinId = `skin${rawId}`;
  const shadeId = `shade${rawId}`;
  const floorId = `floor${rawId}`;
  const skin = look.kind === 'person' ? look.skin : look.tone;
  const mannequin = look.kind === 'mannequin';
  const edge = shade(skin, mannequin ? -0.2 : -0.24);
  const { cx } = m;
  const lines = shade(skin, -0.28);

  return (
    <svg
      viewBox={viewBox ?? `0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="xMidYMax meet"
      className={cn('block h-full w-full', className)}
      role="img"
      aria-label={title ?? 'Virtual try-on figure'}
    >
      <defs>
        <linearGradient id={skinId} gradientUnits="userSpaceOnUse" x1={cx - 95} y1={0} x2={cx + 95} y2={0}>
          <stop offset="0" stopColor={shade(skin, mannequin ? 0.1 : 0.06)} />
          <stop offset="0.5" stopColor={skin} />
          <stop offset="1" stopColor={shade(skin, mannequin ? -0.16 : -0.14)} />
        </linearGradient>
        <linearGradient id={shadeId} gradientUnits="userSpaceOnUse" x1={cx - 105} y1={0} x2={cx + 105} y2={0}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.38" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.62" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.17" />
        </linearGradient>
        <radialGradient id={floorId}>
          <stop offset="0" stopColor="#111827" stopOpacity="0.2" />
          <stop offset="1" stopColor="#111827" stopOpacity="0" />
        </radialGradient>
      </defs>

      {floor && <ellipse cx={cx} cy={m.footY + 3} rx={m.hipHalf * 2.4} ry={9} fill={`url(#${floorId})`} />}

      {look.kind === 'person' && <HairBack m={m} style={look.hair.style} color={look.hair.color} />}
      {look.kind === 'person' && <Ears m={m} skin={skin} />}

      <g fill={`url(#${skinId})`} stroke={edge} strokeWidth={0.8} strokeOpacity={0.5} strokeLinejoin="round">
        <path d={legPath(m, -1)} />
        <path d={legPath(m, 1)} />
        <path d={footPath(m, -1)} />
        <path d={footPath(m, 1)} />
        <path d={torsoPath(m)} />
        <path d={armPath(m, -1, { tip: true })} />
        <path d={armPath(m, 1, { tip: true })} />
        <path d={neckPath(m)} />
        <path d={headPath(m)} stroke="none" />
      </g>

      {/* soft shadow under the chin */}
      <path
        d={`M${f(cx - m.neckHalf)} ${f(m.chinY - 0.01 * m.H)}Q${f(cx)} ${f(m.chinY + 0.026 * m.H)} ${f(cx + m.neckHalf)} ${f(m.chinY - 0.01 * m.H)}Z`}
        fill={shade(skin, -0.28)}
        opacity={0.35}
      />

      {mannequin ? (
        <g fill="none" stroke={lines} strokeWidth={1} opacity={0.45} strokeLinecap="round">
          <path d={`M${f(cx - m.neckHalf * 1.1)} ${f(m.chinY + 0.006 * m.H)}Q${f(cx)} ${f(m.chinY + 0.016 * m.H)} ${f(cx + m.neckHalf * 1.1)} ${f(m.chinY + 0.006 * m.H)}`} />
          <path d={`M${f(cx - m.waistHalf)} ${f(m.waistY)}Q${f(cx)} ${f(m.waistY + 0.012 * m.H)} ${f(cx + m.waistHalf)} ${f(m.waistY)}`} />
          {([-1, 1] as const).map((sd) => {
            const k = armKnots(m, sd);
            return (
              <g key={sd}>
                <path d={`M${f(k[1].x - k[1].w)} ${f(k[1].y)}Q${f(k[1].x)} ${f(k[1].y + 4)} ${f(k[1].x + k[1].w)} ${f(k[1].y)}`} />
                <path d={`M${f(k[2].x - k[2].w)} ${f(k[2].y)}Q${f(k[2].x)} ${f(k[2].y + 3)} ${f(k[2].x + k[2].w)} ${f(k[2].y)}`} />
              </g>
            );
          })}
          <path d={`M${f(cx - m.hipHalf * 0.9)} ${f(m.kneeY)}q${f(m.hipHalf * 0.45)} 5 ${f(m.hipHalf * 0.9)} 0`} />
          <path d={`M${f(cx + m.hipHalf * 0.1)} ${f(m.kneeY)}q${f(m.hipHalf * 0.45)} 5 ${f(m.hipHalf * 0.8)} 0`} />
          <ellipse cx={cx - m.headRx * 0.32} cy={m.headCy - m.headRy * 0.35} rx={m.headRx * 0.18} ry={m.headRy * 0.32} fill="#fff" stroke="none" opacity={0.55} />
        </g>
      ) : (
        <Face m={m} skin={skin} />
      )}

      <GarmentLayers m={m} outfit={outfit} shadeId={shadeId} only="clothes" />

      {look.kind === 'person' && <HairFront m={m} style={look.hair.style} color={look.hair.color} />}

      <GarmentLayers m={m} outfit={outfit} shadeId={shadeId} only="accessories" />

      {heightLabel && (
        <g fill="none" stroke="#9CA3AF" strokeWidth={0.8} opacity={0.8}>
          <path d={`M${VIEW_W - 16} ${f(m.top)}V${f(m.footY)}`} strokeDasharray="2 3" />
          <path d={`M${VIEW_W - 20} ${f(m.top)}h8M${VIEW_W - 20} ${f(m.footY)}h8`} />
          <text x={VIEW_W - 22} y={m.top + 4} textAnchor="end" fontSize={9} fill="#6B7280" stroke="none" fontFamily="Plus Jakarta Sans, sans-serif" fontWeight={600}>
            {heightLabel}
          </text>
        </g>
      )}
    </svg>
  );
}
