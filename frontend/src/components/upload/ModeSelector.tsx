import { motion } from 'framer-motion';
import type { ScanMode } from '../../types';
import { cn } from '../../lib/utils';
import { pillSpring } from '../../lib/motion';

export const MODES: { id: ScanMode; label: string; help: string }[] = [
  { id: 'auto', label: 'Auto-detect', help: 'We decide if it is a single piece or a full look' },
  { id: 'single', label: 'Single Item', help: 'One t-shirt, belt or pair of sunglasses' },
  { id: 'outfit', label: 'Full Outfit', help: 'A full-body photo: top, jeans, shoes, glasses' },
];

interface ModeSelectorProps {
  value: ScanMode;
  onChange: (m: ScanMode) => void;
}

export default function ModeSelector({ value, onChange }: ModeSelectorProps) {
  return (
    <div role="radiogroup" aria-label="Scan mode" className="grid grid-cols-1 gap-1 rounded-2xl border border-line bg-ivory p-1 sm:grid-cols-3">
      {MODES.map((m) => {
        const active = value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(m.id)}
            className="relative rounded-xl px-4 py-3 text-left"
          >
            {active && (
              <motion.span
                layoutId="scan-mode-pill"
                transition={pillSpring}
                className="absolute inset-0 rounded-xl border border-line bg-surface shadow-soft"
              />
            )}
            <span className="relative block">
              <span className={cn('block text-sm font-semibold transition-colors', active ? 'text-ink' : 'text-muted')}>
                {m.label}
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-muted">{m.help}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
