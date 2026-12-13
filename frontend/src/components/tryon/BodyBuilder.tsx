import { useMemo } from 'react';
import { motion } from 'framer-motion';
import type { BodyParams, BodyShape } from '../../types';
import { pillSpring } from '../../lib/motion';
import { cn, needsBorder } from '../../lib/utils';
import { armPath, figureLabel, legPath, metricsFor, SHAPE_OPTIONS, SKIN_TONES, torsoPath, headPath } from '../../lib/body';

/** Tiny silhouette drawn from the same body geometry as the main figure. */
function ShapeIcon({ shape }: { shape: BodyShape }) {
  const m = useMemo(() => metricsFor({ shape, height_cm: 172, waist_in: 31, skin_tone: '#000' }), [shape]);
  return (
    <svg viewBox="55 20 190 420" className="h-12 w-6" aria-hidden="true">
      <g fill="currentColor">
        <path d={headPath(m)} />
        <path d={torsoPath(m)} />
        <path d={armPath(m, -1)} />
        <path d={armPath(m, 1)} />
        <path d={legPath(m, -1, { toY: m.kneeY + 0.2 * m.H })} />
        <path d={legPath(m, 1, { toY: m.kneeY + 0.2 * m.H })} />
      </g>
    </svg>
  );
}

interface Props {
  body: BodyParams;
  onChange: (b: BodyParams) => void;
}

export default function BodyBuilder({ body, onChange }: Props) {
  const set = (patch: Partial<BodyParams>) => onChange({ ...body, ...patch });
  return (
    <div className="space-y-5 rounded-2xl border border-line bg-ivory/50 p-4 sm:p-5">
      <div>
        <p className="label">Body shape</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Body shape">
          {SHAPE_OPTIONS.map((s) => {
            const active = body.shape === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set({ shape: s.id })}
                title={s.hint}
                className={cn(
                  'relative flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors',
                  active ? 'border-transparent text-accent-700' : 'border-line bg-surface text-muted hover:border-gray-300 hover:text-ink',
                )}
              >
                {active && (
                  <motion.span layoutId="body-shape-pill" transition={pillSpring} className="absolute inset-0 rounded-xl bg-accent-50 ring-1 ring-inset ring-accent-200" />
                )}
                <span className="relative z-10">
                  <ShapeIcon shape={s.id} />
                </span>
                <span className="relative z-10 text-[12px] font-semibold leading-tight">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="body-height" className="label !mb-0">
              Height
            </label>
            <span className="text-xs font-semibold tabular-nums text-ink">{figureLabel(body)}</span>
          </div>
          <input
            id="body-height"
            type="range"
            min={150}
            max={195}
            step={1}
            value={body.height_cm}
            onChange={(e) => set({ height_cm: Number(e.target.value) })}
            className="mt-2 w-full"
          />
          <div className="flex justify-between text-[10px] text-muted-light">
            <span>150 cm</span>
            <span>195 cm</span>
          </div>
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="body-waist" className="label !mb-0">
              Waist
            </label>
            <span className="text-xs font-semibold tabular-nums text-ink">{body.waist_in} in</span>
          </div>
          <input
            id="body-waist"
            type="range"
            min={24}
            max={42}
            step={1}
            value={body.waist_in}
            onChange={(e) => set({ waist_in: Number(e.target.value) })}
            className="mt-2 w-full"
          />
          <div className="flex justify-between text-[10px] text-muted-light">
            <span>24 in</span>
            <span>42 in</span>
          </div>
        </div>
      </div>

      <div>
        <p className="label">Skin tone</p>
        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Skin tone">
          {SKIN_TONES.map((t) => {
            const active = body.skin_tone.toLowerCase() === t.hex.toLowerCase();
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={t.name}
                title={t.name}
                onClick={() => set({ skin_tone: t.hex })}
                className={cn(
                  'h-8 w-8 rounded-full transition-transform hover:scale-110',
                  needsBorder(t.hex) && 'border border-gray-300',
                  active && 'ring-2 ring-accent ring-offset-2 ring-offset-ivory',
                )}
                style={{ backgroundColor: t.hex }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
