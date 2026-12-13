import { useEffect, useState } from 'react';
import { animate, motion } from 'framer-motion';

export function scoreTone(score: number): { stroke: string; label: string } {
  if (score >= 75) return { stroke: '#10B981', label: 'Excellent match' };
  if (score >= 50) return { stroke: '#F59E0B', label: 'Decent match' };
  return { stroke: '#9CA3AF', label: 'Weak match' };
}

interface ScoreRingProps {
  value: number; // 0..100
  size?: number;
}

export default function ScoreRing({ value, size = 168 }: ScoreRingProps) {
  const v = Math.max(0, Math.min(100, value));
  const [shown, setShown] = useState(0);
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(v);

  useEffect(() => {
    const controls = animate(0, v, { duration: 1.3, ease: 'easeOut', onUpdate: (n) => setShown(Math.round(n)) });
    return () => controls.stop();
  }, [v]);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Closet compatibility ${v} out of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#F4F4F6" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone.stroke}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ duration: 1.3, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="heading-serif text-5xl leading-none">{shown}</span>
        <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">/ 100</span>
      </div>
    </div>
  );
}
