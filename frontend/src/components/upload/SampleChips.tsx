import { useState } from 'react';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { cn } from '../../lib/utils';
import { fetchSample, sampleUrl, type Sample } from './samples';
import { useApp } from '../../store/AppContext';

interface SampleChipsProps {
  samples: Sample[];
  onPick: (file: File, sample: Sample) => void;
  disabled?: boolean;
}

export default function SampleChips({ samples, onPick, disabled }: SampleChipsProps) {
  const { toast } = useApp();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  const pick = async (sample: Sample) => {
    if (disabled || loadingId) return;
    setLoadingId(sample.id);
    try {
      const file = await fetchSample(sample);
      onPick(file, sample);
    } catch {
      toast('Could not load that sample photo. Check your connection or upload your own.', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div>
      <p className="eyebrow mb-3 flex items-center gap-1.5">
        <Sparkles size={13} strokeWidth={1.75} /> Try a sample photo
      </p>
      <div className="flex flex-wrap gap-2.5">
        {samples.map((s) => (
          <motion.button
            key={s.id}
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            disabled={disabled || !!loadingId}
            onClick={() => pick(s)}
            aria-label={`Use sample photo: ${s.label}`}
            className={cn(
              'chip gap-2 py-1 pl-1 pr-3 transition hover:border-accent-200 hover:text-ink disabled:opacity-60',
              loadingId === s.id && 'animate-pulse-soft border-accent-200',
            )}
          >
            {broken[s.id] ? (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ivory text-[10px] font-semibold text-muted">
                {s.label.slice(0, 1)}
              </span>
            ) : (
              <img
                src={sampleUrl(s.id, 96)}
                alt=""
                loading="lazy"
                onError={() => setBroken((prev) => ({ ...prev, [s.id]: true }))}
                className="h-7 w-7 rounded-full bg-ivory object-cover"
              />
            )}
            {loadingId === s.id ? 'Loading…' : s.label}
          </motion.button>
        ))}
      </div>
    </div>
  );
}
