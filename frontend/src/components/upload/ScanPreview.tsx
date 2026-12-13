import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { DetectedItem } from '../../types';
import { cn } from '../../lib/utils';

const STATUS = ['Isolating foreground…', 'Detecting garments…', 'Reading colors & fabrics…'];

interface ScanPreviewProps {
  src: string;
  scanning: boolean;
  items?: DetectedItem[];
  included?: Record<string, boolean>;
  hoverId?: string | null;
  onHover?: (id: string | null) => void;
  statusMessages?: string[];
  className?: string;
}

function Corner({ pos }: { pos: string }) {
  return <span className={cn('absolute h-6 w-6 border-accent-400', pos)} aria-hidden="true" />;
}

export default function ScanPreview({
  src,
  scanning,
  items = [],
  included = {},
  hoverId,
  onHover,
  statusMessages = STATUS,
  className,
}: ScanPreviewProps) {
  const [step, setStep] = useState(0);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!scanning) return;
    setStep(0);
    const t = setInterval(() => setStep((s) => (s + 1) % statusMessages.length), 1100);
    return () => clearInterval(t);
  }, [scanning, statusMessages.length]);

  return (
    <div className={cn('relative mx-auto w-fit max-w-full overflow-hidden rounded-2xl border border-line bg-ivory shadow-soft', className)}>
      {brokenSrc === src ? (
        <div className="flex min-h-[260px] min-w-[260px] items-center justify-center p-6 text-xs text-muted">
          Could not preview uploaded photo
        </div>
      ) : (
        <img
          src={src}
          alt="Your uploaded photo"
          onError={() => setBrokenSrc(src)}
          className="block max-h-[68vh] w-auto max-w-full"
          draggable={false}
        />
      )}

      <AnimatePresence>
        {scanning && (
          <motion.div
            key="scan"
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.4 } }}
          >
            <motion.div
              className="absolute inset-0 bg-accent/10"
              animate={{ opacity: [0.35, 1, 0.35] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            />
            <div className="scan-grid" />
            <div className="scan-beam" />
            <div className="absolute inset-3" aria-hidden="true">
              <Corner pos="left-0 top-0 rounded-tl-lg border-l-2 border-t-2" />
              <Corner pos="right-0 top-0 rounded-tr-lg border-r-2 border-t-2" />
              <Corner pos="bottom-0 left-0 rounded-bl-lg border-b-2 border-l-2" />
              <Corner pos="bottom-0 right-0 rounded-br-lg border-b-2 border-r-2" />
            </div>
            <div className="absolute inset-x-0 bottom-4 flex justify-center px-4" role="status" aria-live="polite">
              <div className="glass flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-accent-700 shadow-soft">
                <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-accent" />
                <AnimatePresence mode="wait">
                  <motion.span
                    key={step}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                  >
                    {statusMessages[step]}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!scanning &&
        items.map((it, i) => {
          if (!it.bbox) return null;
          const [x, y, w, h] = it.bbox;
          const active = hoverId === it.temp_id;
          const on = included[it.temp_id] !== false;
          return (
            <motion.div
              key={it.temp_id}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: on ? 1 : 0.35, scale: 1 }}
              transition={{ delay: 0.1 + i * 0.08, duration: 0.35 }}
              onMouseEnter={() => onHover?.(it.temp_id)}
              onMouseLeave={() => onHover?.(null)}
              className={cn(
                'absolute rounded-md border-2 transition-colors',
                active ? 'border-accent bg-accent/15 shadow-glow' : 'border-white/90 bg-transparent shadow-[0_0_0_1px_rgba(79,70,229,0.5)]',
              )}
              style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
            >
              <span
                className={cn(
                  'absolute left-0 top-0 max-w-full truncate rounded-br-md px-1.5 py-0.5 text-[10px] font-semibold leading-tight',
                  active ? 'bg-accent text-white' : 'bg-white/90 text-accent-700',
                )}
              >
                {it.name}
              </span>
            </motion.div>
          );
        })}
    </div>
  );
}
