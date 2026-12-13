import { useEffect, useRef, useState } from 'react';
import { animate, motion } from 'framer-motion';
import { Check, Lightbulb, Shirt } from 'lucide-react';
import type { OutfitRating } from '../../types';
import { cn, needsBorder } from '../../lib/utils';

function useCountUp(target: number, duration = 0.9): number {
  const [v, setV] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const c = animate(prev.current, target, {
      duration,
      ease: 'easeOut',
      onUpdate: (x) => {
        prev.current = x;
        setV(x);
      },
    });
    return () => c.stop();
  }, [target, duration]);
  return v;
}

interface Props {
  rating: OutfitRating | null;
  loading: boolean;
  title?: string;
  rationale?: string;
  canWear: boolean;
  wearing: boolean;
  onWear: () => void;
}

const RING_R = 34;
const RING_C = 2 * Math.PI * RING_R;

export default function RatingCard({ rating, loading, title, rationale, canWear, wearing, onWear }: Props) {
  const score = useCountUp(rating?.score ?? 0);

  return (
    <section className="card relative overflow-hidden p-5 sm:p-6" aria-label="AI outfit rating">
      <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-accent-50 blur-2xl" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">AI outfit rating</p>
          <h2 className="heading-serif mt-1 truncate text-3xl">{title || 'Rating & colour harmony'}</h2>
        </div>
        {loading && rating && <span className="badge-ai animate-pulse-soft">Rescoring…</span>}
      </div>

      {!rating && loading && (
        <div className="relative mt-5 space-y-3" aria-busy="true">
          <div className="skeleton h-20 w-full" />
          <div className="skeleton h-4 w-3/4" />
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton h-16 w-full" />
        </div>
      )}

      {!rating && !loading && (
        <p className="relative mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Generate an outfit or pick a few pieces to see its score, colour harmony and styling advice.
        </p>
      )}

      {rating && (
        <div className={cn('relative transition-opacity', loading && 'opacity-60')}>
          {rationale && <p className="mt-1 text-sm text-muted">{rationale}</p>}

          <div className="mt-5 flex items-center justify-between gap-4">
            <div className="flex items-baseline gap-2">
              <span className="font-serif text-7xl leading-none tracking-tight text-ink tabular-nums" aria-label={`Score ${rating.score.toFixed(1)} out of 10`}>
                {score.toFixed(1)}
              </span>
              <span className="font-serif text-2xl text-muted-light">/ 10</span>
            </div>
            <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label="Score meter" className="shrink-0">
              <circle cx="42" cy="42" r={RING_R} fill="none" stroke="#EEF2FF" strokeWidth="7" />
              <motion.circle
                key={rating.score}
                cx="42"
                cy="42"
                r={RING_R}
                fill="none"
                stroke="#4F46E5"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={RING_C}
                initial={{ strokeDashoffset: RING_C }}
                animate={{ strokeDashoffset: RING_C * (1 - Math.min(10, rating.score) / 10) }}
                transition={{ duration: 1, ease: 'easeOut' }}
                transform="rotate(-90 42 42)"
              />
              <text x="42" y="47" textAnchor="middle" fontSize="15" fontWeight="700" fill="#111827" fontFamily="Plus Jakarta Sans, sans-serif">
                {Math.round(rating.score * 10)}%
              </text>
            </svg>
          </div>

          <ul className="mt-5 space-y-3">
            {rating.breakdown.map((b, i) => (
              <li key={b.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-ink-soft">{b.label}</span>
                  <span className="font-semibold tabular-nums text-ink">{b.score.toFixed(1)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-ivory">
                  <motion.div
                    key={`${b.label}-${b.score}`}
                    className="h-full rounded-full bg-gradient-to-r from-accent-300 to-accent"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, Math.max(0, b.score * 10))}%` }}
                    transition={{ duration: 0.8, delay: 0.1 + i * 0.07, ease: 'easeOut' }}
                  />
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-6 rounded-2xl border border-line bg-ivory/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="eyebrow">Colour harmony</p>
              <span className="text-xs font-semibold tabular-nums text-muted">{rating.harmony.score.toFixed(1)} / 10</span>
            </div>
            <p className="heading-serif mt-1 text-2xl">{rating.harmony.scheme}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {rating.harmony.palette.map((c, i) => (
                <motion.span
                  key={`${c.hex}-${i}`}
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.05 * i, type: 'spring', stiffness: 380, damping: 26 }}
                  title={`${c.name} ${c.hex}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-1 pl-1 pr-2.5 text-[11px] font-medium text-ink-soft"
                >
                  <span className={cn('h-4 w-4 rounded-full', needsBorder(c.hex) && 'ring-1 ring-inset ring-gray-300')} style={{ backgroundColor: c.hex }} />
                  {c.name}
                </motion.span>
              ))}
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">{rating.harmony.notes}</p>
          </div>

          <div className="mt-4 flex gap-3 rounded-2xl border border-amber-100 bg-amber-50 p-4">
            <Lightbulb size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-700">Styling advice</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{rating.advice}</p>
            </div>
          </div>
        </div>
      )}

      <div className="relative mt-5">
        <button type="button" onClick={onWear} disabled={!canWear || wearing} className="btn-dark w-full sm:w-auto">
          {wearing ? <Check size={16} strokeWidth={2} /> : <Shirt size={16} strokeWidth={1.75} />}
          {wearing ? 'Logged for today' : 'Wear this today'}
        </button>
      </div>
    </section>
  );
}
