import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, MapPin, Snowflake, Sun } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { cn } from '../../lib/utils';
import type { WeatherIcon } from '../../types';

const ICONS: Record<WeatherIcon, LucideIcon> = {
  clear: Sun,
  clouds: Cloud,
  rain: CloudRain,
  drizzle: CloudDrizzle,
  storm: CloudLightning,
  snow: Snowflake,
  mist: CloudFog,
};

const SUGGESTIONS = ['Gwalior', 'Delhi', 'Mumbai', 'Bengaluru', 'London', 'New York'];

export default function WeatherPill() {
  const { city, setCity, weather, weatherLoading } = useApp();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(city);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    setDraft(city);
    const t = window.setTimeout(() => inputRef.current?.select(), 30);
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, city]);

  const commit = (value: string) => {
    const v = value.trim();
    if (v) setCity(v);
    setOpen(false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    commit(draft);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const Icon = weather ? ICONS[weather.icon] ?? Cloud : Cloud;
  const showSkeleton = weatherLoading && !weather;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={weather ? `Weather in ${weather.city}: ${Math.round(weather.temp_c)} degrees, ${weather.condition}. Change city` : 'Change city'}
        className={cn(
          'flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm font-medium text-ink-soft shadow-soft transition hover:border-gray-300 hover:text-ink',
          weatherLoading && weather ? 'opacity-80' : '',
        )}
      >
        {showSkeleton ? (
          <>
            <span className="skeleton h-4 w-4 rounded-full" />
            <span className="skeleton hidden h-3.5 w-24 sm:block" />
          </>
        ) : (
          <>
            <Icon size={17} strokeWidth={1.75} className="text-amber-600" aria-hidden />
            <span className="hidden whitespace-nowrap sm:inline">
              {weather ? (
                <>
                  <span className="text-ink">{weather.city}</span>
                  <span className="mx-1.5 text-muted-light">·</span>
                  {Math.round(weather.temp_c)}°C <span className="text-muted">{weather.condition}</span>
                </>
              ) : (
                city
              )}
            </span>
            <span className="whitespace-nowrap sm:hidden">{weather ? `${Math.round(weather.temp_c)}°` : city.slice(0, 3)}</span>
          </>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Change city"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="absolute right-0 top-12 z-50 w-72 origin-top-right rounded-2xl border border-line bg-surface p-4 shadow-lift"
          >
            <form onSubmit={onSubmit}>
              <label htmlFor="city-input" className="label">
                City for weather-aware styling
              </label>
              <div className="relative">
                <MapPin size={16} strokeWidth={1.75} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  id="city-input"
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKey}
                  placeholder="Search a city"
                  className="input pl-9"
                  autoComplete="off"
                />
              </div>
              <p className="mt-2 text-[11px] text-muted">Press Enter to apply, Esc to cancel.</p>
            </form>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => commit(s)}
                  className={cn(
                    'chip transition hover:border-accent-200 hover:bg-accent-50 hover:text-accent-700',
                    s.toLowerCase() === city.toLowerCase() ? 'border-accent-200 bg-accent-50 text-accent-700' : '',
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
