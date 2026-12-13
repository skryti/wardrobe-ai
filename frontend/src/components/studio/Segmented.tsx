import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { pillSpring } from '../../lib/motion';
import { cn } from '../../lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface Props<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (v: T) => void;
  /** Unique shared-layout id for the sliding pill. */
  layoutId: string;
  ariaLabel: string;
  /** "track" = iOS-style segmented control, "chips" = wrapping selectable pills. */
  variant?: 'track' | 'chips';
  className?: string;
  fullWidth?: boolean;
}

/** Segmented control / chip group with a framer-motion shared-layout pill. */
export default function Segmented<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  variant = 'track',
  className,
  fullWidth,
}: Props<T>) {
  if (variant === 'chips') {
    return (
      <div role="radiogroup" aria-label={ariaLabel} className={cn('flex flex-wrap gap-2', className)}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={cn(
                'relative inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors',
                active ? 'border-transparent text-accent-700' : 'border-line bg-surface text-ink-soft hover:border-gray-300 hover:bg-ivory',
              )}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  transition={pillSpring}
                  className="absolute inset-0 rounded-full bg-accent-50 ring-1 ring-inset ring-accent-200"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {o.icon}
                {o.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('inline-flex rounded-xl border border-line bg-ivory p-1', fullWidth && 'flex w-full', className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
              fullWidth && 'flex-1',
              active ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={pillSpring}
                className="absolute inset-0 rounded-lg bg-surface shadow-soft ring-1 ring-black/5"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
