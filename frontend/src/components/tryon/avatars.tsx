import type { BodyParams } from '../../types';
import { shade } from '../../lib/utils';
import type { BodyMetrics } from '../../lib/body';
import { f } from '../../lib/body';

export type HairStyle = 'short-textured' | 'long-bun' | 'curly-shoulder' | 'afro-puff';

export type FigureLook =
  | { kind: 'person'; skin: string; hair: { style: HairStyle; color: string } }
  | { kind: 'mannequin'; tone: string };

export interface AvatarDef {
  id: string;
  name: string;
  descriptor: string;
  body: BodyParams;
  look: Extract<FigureLook, { kind: 'person' }>;
  backdrop: [string, string];
}

export interface StudioModelDef {
  id: string;
  name: string;
  descriptor: string;
  body: BodyParams;
  look: Extract<FigureLook, { kind: 'mannequin' }>;
}

export const AVATARS: AvatarDef[] = [
  {
    id: 'avatar-aarav',
    name: 'Aarav',
    descriptor: 'Short textured hair',
    body: { shape: 'inverted-triangle', height_cm: 178, waist_in: 31, skin_tone: '#C98F62' },
    look: { kind: 'person', skin: '#C98F62', hair: { style: 'short-textured', color: '#2A211D' } },
    backdrop: ['#EEF0F6', '#E1E5EF'],
  },
  {
    id: 'avatar-naina',
    name: 'Naina',
    descriptor: 'Long hair, low bun',
    body: { shape: 'hourglass', height_cm: 165, waist_in: 27, skin_tone: '#E2B68E' },
    look: { kind: 'person', skin: '#E2B68E', hair: { style: 'long-bun', color: '#3A2B24' } },
    backdrop: ['#F6EFEA', '#EBDFD6'],
  },
  {
    id: 'avatar-zara',
    name: 'Zara',
    descriptor: 'Curly, shoulder length',
    body: { shape: 'pear', height_cm: 169, waist_in: 29, skin_tone: '#8A5A3C' },
    look: { kind: 'person', skin: '#8A5A3C', hair: { style: 'curly-shoulder', color: '#221915' } },
    backdrop: ['#EEF3EF', '#E0EAE3'],
  },
  {
    id: 'avatar-kofi',
    name: 'Kofi',
    descriptor: 'Close crop, afro puff',
    body: { shape: 'rectangle', height_cm: 186, waist_in: 33, skin_tone: '#5E3B29' },
    look: { kind: 'person', skin: '#5E3B29', hair: { style: 'afro-puff', color: '#171211' } },
    backdrop: ['#F4F1EA', '#E9E4D8'],
  },
];

export const STUDIO_MODELS: StudioModelDef[] = [
  {
    id: 'studio-classic',
    name: 'Classic Form',
    descriptor: 'Dress-form proportions',
    body: { shape: 'hourglass', height_cm: 172, waist_in: 28, skin_tone: '#D9D2C7' },
    look: { kind: 'mannequin', tone: '#D9D2C7' },
  },
  {
    id: 'studio-athletic',
    name: 'Athletic Form',
    descriptor: 'Broad, tall frame',
    body: { shape: 'inverted-triangle', height_cm: 186, waist_in: 31, skin_tone: '#D2CBC0' },
    look: { kind: 'mannequin', tone: '#D2CBC0' },
  },
  {
    id: 'studio-petite',
    name: 'Petite Form',
    descriptor: 'Compact, softer lines',
    body: { shape: 'pear', height_cm: 157, waist_in: 26, skin_tone: '#DDD6CC' },
    look: { kind: 'mannequin', tone: '#DDD6CC' },
  },
];

/* ------------------------------------------------------------------ hair */

interface HairProps {
  m: BodyMetrics;
  style: HairStyle;
  color: string;
}

/** Hair cap hugging the skull, with a curved hairline. */
function cap(m: BodyMetrics, o: { out: number; top: number; hairline: number; temple: number }): string {
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;
  const { out, top, hairline, temple } = o;
  return (
    `M${f(cx - rx * 1.03)} ${f(cy + ry * temple)}` +
    `C${f(cx - rx * 1.12 * out)} ${f(cy - ry * 0.75)} ${f(cx - rx * 0.7)} ${f(cy - ry * top)} ${f(cx)} ${f(cy - ry * top)}` +
    `C${f(cx + rx * 0.7)} ${f(cy - ry * top)} ${f(cx + rx * 1.12 * out)} ${f(cy - ry * 0.75)} ${f(cx + rx * 1.03)} ${f(cy + ry * temple)}` +
    `C${f(cx + rx * 0.98)} ${f(cy - ry * 0.2)} ${f(cx + rx * 0.6)} ${f(cy + ry * hairline)} ${f(cx)} ${f(cy + ry * hairline)}` +
    `C${f(cx - rx * 0.6)} ${f(cy + ry * hairline)} ${f(cx - rx * 0.98)} ${f(cy - ry * 0.2)} ${f(cx - rx * 1.03)} ${f(cy + ry * temple)}Z`
  );
}

const CURLS_BACK: [number, number, number][] = [
  [-1.25, -0.25, 0.52], [-1.4, 0.3, 0.5], [-1.38, 0.9, 0.48], [-1.28, 1.5, 0.46], [-1.1, 2.0, 0.42],
  [1.25, -0.25, 0.52], [1.4, 0.3, 0.5], [1.38, 0.9, 0.48], [1.28, 1.5, 0.46], [1.1, 2.0, 0.42],
  [-0.85, -0.85, 0.5], [0, -1.08, 0.56], [0.85, -0.85, 0.5],
];

const CURLS_FRONT: [number, number, number][] = [
  [-1.1, 0.35, 0.3], [-1.18, 0.85, 0.3], [-1.14, 1.35, 0.28],
  [1.1, 0.35, 0.3], [1.18, 0.85, 0.3], [1.14, 1.35, 0.28],
];

export function HairBack({ m, style, color }: HairProps) {
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;
  const hi = shade(color, 0.12);
  if (style === 'curly-shoulder') {
    return (
      <g fill={color}>
        <ellipse cx={cx} cy={cy + ry * 0.2} rx={rx * 1.3} ry={ry * 1.25} />
        {CURLS_BACK.map(([dx, dy, r], i) => (
          <circle key={i} cx={cx + dx * rx} cy={cy + dy * ry} r={r * rx} fill={i % 3 === 0 ? hi : color} />
        ))}
        <ellipse cx={cx} cy={cy + ry * 1.2} rx={rx * 1.2} ry={ry * 0.8} />
      </g>
    );
  }
  if (style === 'afro-puff') {
    const puff: [number, number, number][] = [
      [0, -0.62, 1.3], [-0.95, -0.35, 0.72], [0.95, -0.35, 0.72], [-0.62, -1.0, 0.8], [0.62, -1.0, 0.8], [0, -1.3, 0.78],
    ];
    return (
      <g fill={color}>
        {puff.map(([dx, dy, r], i) => (
          <circle key={i} cx={cx + dx * rx} cy={cy + dy * ry} r={r * rx} fill={i === 5 ? hi : color} />
        ))}
        <ellipse cx={cx} cy={cy - ry * 0.1} rx={rx * 1.08} ry={ry * 1.05} />
      </g>
    );
  }
  if (style === 'long-bun') {
    return (
      <g>
        <ellipse cx={cx + rx * 0.86} cy={cy + ry * 1.28} rx={rx * 0.5} ry={ry * 0.46} fill={color} />
        <path
          d={`M${f(cx + rx * 0.5)} ${f(cy + ry * 1.2)}Q${f(cx + rx * 0.9)} ${f(cy + ry * 1.05)} ${f(cx + rx * 1.28)} ${f(cy + ry * 1.3)}`}
          fill="none"
          stroke={hi}
          strokeWidth={1.2}
          strokeLinecap="round"
          opacity={0.7}
        />
        <ellipse cx={cx} cy={cy - ry * 0.1} rx={rx * 1.06} ry={ry * 1.08} fill={color} />
      </g>
    );
  }
  return <ellipse cx={cx} cy={cy - ry * 0.08} rx={rx * 1.04} ry={ry * 1.04} fill={color} />;
}

export function HairFront({ m, style, color }: HairProps) {
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;
  const hi = shade(color, 0.16);
  const lo = shade(color, -0.25);
  if (style === 'short-textured') {
    return (
      <g>
        <path d={cap(m, { out: 1.04, top: 1.13, hairline: -0.5, temple: -0.05 })} fill={color} />
        <g fill="none" stroke={hi} strokeWidth={1.2} strokeLinecap="round" opacity={0.75}>
          <path d={`M${f(cx - rx * 0.55)} ${f(cy - ry * 0.82)}q${f(rx * 0.22)} ${f(-ry * 0.12)} ${f(rx * 0.42)} ${f(0)}`} />
          <path d={`M${f(cx + rx * 0.05)} ${f(cy - ry * 0.98)}q${f(rx * 0.25)} ${f(-ry * 0.06)} ${f(rx * 0.45)} ${f(ry * 0.08)}`} />
          <path d={`M${f(cx + rx * 0.35)} ${f(cy - ry * 0.7)}q${f(rx * 0.2)} ${f(-ry * 0.08)} ${f(rx * 0.35)} ${f(ry * 0.04)}`} />
        </g>
      </g>
    );
  }
  if (style === 'long-bun') {
    return (
      <g>
        <path d={cap(m, { out: 1.0, top: 1.09, hairline: -0.42, temple: 0.42 })} fill={color} />
        <path
          d={`M${f(cx - rx * 0.12)} ${f(cy - ry * 1.05)}Q${f(cx - rx * 0.02)} ${f(cy - ry * 0.7)} ${f(cx + rx * 0.05)} ${f(cy - ry * 0.4)}`}
          fill="none"
          stroke={lo}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
        <path
          d={`M${f(cx - rx * 0.9)} ${f(cy - ry * 0.35)}Q${f(cx - rx * 0.3)} ${f(cy - ry * 1.0)} ${f(cx + rx * 0.4)} ${f(cy - ry * 0.9)}`}
          fill="none"
          stroke={hi}
          strokeWidth={1.1}
          strokeLinecap="round"
          opacity={0.6}
        />
      </g>
    );
  }
  if (style === 'curly-shoulder') {
    const hairlineCurls: [number, number, number][] = [
      [-0.88, -0.6, 0.34], [-0.55, -0.82, 0.36], [-0.2, -0.9, 0.36], [0.2, -0.9, 0.36], [0.55, -0.82, 0.36], [0.88, -0.6, 0.34],
    ];
    return (
      <g>
        <path d={cap(m, { out: 1.08, top: 1.12, hairline: -0.62, temple: 0.1 })} fill={color} />
        {hairlineCurls.map(([dx, dy, r], i) => (
          <circle key={i} cx={cx + dx * rx} cy={cy + dy * ry} r={r * rx} fill={i % 2 ? hi : color} />
        ))}
        {CURLS_FRONT.map(([dx, dy, r], i) => (
          <circle key={`f${i}`} cx={cx + dx * rx} cy={cy + dy * ry} r={r * rx} fill={i % 2 ? color : hi} />
        ))}
      </g>
    );
  }
  // afro puff: sharp, close-cropped hairline over the forehead
  return (
    <g>
      <path d={cap(m, { out: 1.02, top: 1.12, hairline: -0.55, temple: -0.1 })} fill={color} />
      <path
        d={`M${f(cx - rx * 0.78)} ${f(cy - ry * 0.46)}Q${f(cx)} ${f(cy - ry * 0.9)} ${f(cx + rx * 0.78)} ${f(cy - ry * 0.46)}`}
        fill="none"
        stroke={hi}
        strokeWidth={1.2}
        strokeLinecap="round"
        opacity={0.5}
      />
    </g>
  );
}

/** Soft, minimal editorial face: closed-eye arcs, brows, nose line, small mouth. */
export function Face({ m, skin }: { m: BodyMetrics; skin: string }) {
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;
  const ink = shade(skin, -0.55);
  const brow = shade(skin, -0.5);
  const lip = shade(skin, -0.22);
  const blush = shade(skin, -0.12);
  return (
    <g strokeLinecap="round" fill="none">
      <g stroke={brow} strokeWidth={1.4} opacity={0.85}>
        <path d={`M${f(cx - rx * 0.62)} ${f(cy - ry * 0.12)}Q${f(cx - rx * 0.4)} ${f(cy - ry * 0.22)} ${f(cx - rx * 0.16)} ${f(cy - ry * 0.13)}`} />
        <path d={`M${f(cx + rx * 0.62)} ${f(cy - ry * 0.12)}Q${f(cx + rx * 0.4)} ${f(cy - ry * 0.22)} ${f(cx + rx * 0.16)} ${f(cy - ry * 0.13)}`} />
      </g>
      <g stroke={ink} strokeWidth={1.5}>
        <path d={`M${f(cx - rx * 0.56)} ${f(cy + ry * 0.07)}Q${f(cx - rx * 0.4)} ${f(cy + ry * 0.14)} ${f(cx - rx * 0.24)} ${f(cy + ry * 0.07)}`} />
        <path d={`M${f(cx + rx * 0.56)} ${f(cy + ry * 0.07)}Q${f(cx + rx * 0.4)} ${f(cy + ry * 0.14)} ${f(cx + rx * 0.24)} ${f(cy + ry * 0.07)}`} />
      </g>
      <path
        d={`M${f(cx + rx * 0.04)} ${f(cy + ry * 0.12)}Q${f(cx + rx * 0.14)} ${f(cy + ry * 0.36)} ${f(cx - rx * 0.04)} ${f(cy + ry * 0.4)}`}
        stroke={blush}
        strokeWidth={1.3}
        opacity={0.8}
      />
      <path
        d={`M${f(cx - rx * 0.26)} ${f(cy + ry * 0.6)}Q${f(cx)} ${f(cy + ry * 0.72)} ${f(cx + rx * 0.26)} ${f(cy + ry * 0.6)}`}
        stroke={lip}
        strokeWidth={1.7}
      />
    </g>
  );
}

export function Ears({ m, skin }: { m: BodyMetrics; skin: string }) {
  const { cx, headCy: cy, headRx: rx, headRy: ry } = m;
  return (
    <g fill={shade(skin, -0.06)}>
      <ellipse cx={cx - rx * 1.0} cy={cy + ry * 0.14} rx={rx * 0.13} ry={ry * 0.2} />
      <ellipse cx={cx + rx * 1.0} cy={cy + ry * 0.14} rx={rx * 0.13} ry={ry * 0.2} />
    </g>
  );
}
