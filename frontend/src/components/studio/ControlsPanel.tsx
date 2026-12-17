import { motion } from 'framer-motion';
import { Briefcase, CloudRain, Coffee, Flower2, GraduationCap, PartyPopper, Sparkles, Sun, Wand2, Shirt, Wind } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Mood, Occasion, Outfit, Weather } from '../../types';
import { MOODS, OCCASIONS } from '../../types';
import { cn } from '../../lib/utils';
import Segmented from './Segmented';

export type StudioMode = 'ai' | 'diy';

const OCCASION_ICONS: Record<Occasion, ReactNode> = {
  'College / Everyday': <GraduationCap size={15} strokeWidth={1.75} />,
  'Smart Casual': <Coffee size={15} strokeWidth={1.75} />,
  'Party / Night Out': <PartyPopper size={15} strokeWidth={1.75} />,
  'Formal / Presentation': <Briefcase size={15} strokeWidth={1.75} />,
  'Ethnic / Festive': <Flower2 size={15} strokeWidth={1.75} />,
};

export function SourceBadge({ source }: { source: Outfit['source'] }) {
  if (source === 'gemini')
    return (
      <span className="badge-ai">
        <Sparkles size={11} strokeWidth={2} /> Gemini AI
      </span>
    );
  if (source === 'rules')
    return (
      <span className="chip !px-2 !py-0.5 !text-[11px] !font-semibold">
        <Wand2 size={11} strokeWidth={2} /> Rules engine
      </span>
    );
  return <span className="badge-laundry">Offline</span>;
}

function weatherHint(w: Weather): string {
  if (!w.is_live || w.temp_c === null) return 'Live weather unavailable — styling without temperature bias';
  if (w.is_rainy) return 'Rain expected — darker bottoms and boots favoured';
  if (w.temp_c >= 26) return 'Warm — heavy layers skipped';
  if (w.temp_c <= 16) return 'Cool — an extra layer will be added';
  return 'Mild — balanced, breathable layers';
}

interface Props {
  mode: StudioMode;
  onMode: (m: StudioMode) => void;
  occasion: Occasion;
  onOccasion: (o: Occasion) => void;
  mood: Mood;
  onMood: (m: Mood) => void;
  adaptWeather: boolean;
  onAdaptWeather: (v: boolean) => void;
  weather: Weather | null;
  city: string;
  generating: boolean;
  onGenerate: () => void;
  source: Outfit['source'] | null;
  children?: ReactNode; // DIY picker slot
}

export default function ControlsPanel(p: Props) {
  const liveTemp = p.weather?.is_live && p.weather.temp_c !== null ? p.weather.temp_c : null;
  const WeatherIcon = p.weather?.is_rainy ? CloudRain : liveTemp !== null && liveTemp >= 26 ? Sun : Wind;
  return (
    <section className="card p-5 sm:p-6" aria-label="Outfit controls">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Compose</p>
          <h2 className="heading-serif mt-1 text-3xl">Your look</h2>
        </div>
        <Segmented
          layoutId="studio-mode-pill"
          ariaLabel="Outfit mode"
          value={p.mode}
          onChange={p.onMode}
          options={[
            { value: 'ai', label: 'AI Generator', icon: <Sparkles size={14} strokeWidth={1.75} /> },
            { value: 'diy', label: 'Build & Try', icon: <Shirt size={14} strokeWidth={1.75} /> },
          ]}
        />
      </div>

      <div className="mt-6">
        <p className="label">Occasion</p>
        <Segmented
          variant="chips"
          layoutId="studio-occasion-pill"
          ariaLabel="Occasion"
          value={p.occasion}
          onChange={p.onOccasion}
          options={OCCASIONS.map((o) => ({ value: o, label: o, icon: OCCASION_ICONS[o] }))}
        />
      </div>

      {p.mode === 'ai' && (
        <>
          <div className="mt-5">
            <p className="label">Mood</p>
            <Segmented
              variant="chips"
              layoutId="studio-mood-pill"
              ariaLabel="Mood"
              value={p.mood}
              onChange={p.onMood}
              options={MOODS.map((m) => ({ value: m, label: m }))}
            />
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-line bg-ivory/70 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-amber-600 shadow-soft ring-1 ring-line">
                <WeatherIcon size={17} strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">Adapt to local weather</p>
                <p className="truncate text-xs text-muted">
                  {p.weather
                    ? liveTemp !== null
                      ? `${p.weather.city || p.city} · ${Math.round(liveTemp)}°C ${p.weather.condition} — ${weatherHint(p.weather)}`
                      : `${p.weather.city || p.city} · Weather unavailable`
                    : `Fetching conditions for ${p.city}…`}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={p.adaptWeather}
              aria-label="Adapt to local weather"
              onClick={() => p.onAdaptWeather(!p.adaptWeather)}
              className={cn(
                'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                p.adaptWeather ? 'bg-accent' : 'bg-gray-300',
              )}
            >
              <motion.span
                layout
                transition={{ type: 'spring', stiffness: 500, damping: 34 }}
                className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', p.adaptWeather ? 'right-0.5' : 'left-0.5')}
              />
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={p.onGenerate}
              disabled={p.generating}
              className="btn-primary relative flex-1 overflow-hidden py-3 sm:flex-none sm:px-6"
            >
              {p.generating && (
                <span className="absolute inset-0 animate-shimmer bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.28),transparent)] bg-[length:240px_100%]" />
              )}
              <span className={cn('relative inline-flex items-center gap-2', p.generating && 'animate-pulse-soft')}>
                <Sparkles size={16} strokeWidth={1.75} />
                {p.generating ? 'Styling your look…' : 'Generate AI Outfit'}
              </span>
            </button>
            {p.source && (
              <span className="inline-flex items-center gap-2 text-xs text-muted">
                Source <SourceBadge source={p.source} />
              </span>
            )}
          </div>
        </>
      )}

      {p.mode === 'diy' && p.children}
    </section>
  );
}
