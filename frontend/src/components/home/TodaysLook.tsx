import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  MapPin,
  Shuffle,
  Snowflake,
  Sparkles,
  Sun,
  Wand2,
} from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { api } from '../../services/api';
import type { Outfit, StyleGender, Weather, WeatherIcon, WardrobeItem } from '../../types';
import { STORAGE_KEYS } from '../../lib/config';
import ItemImage from '../common/ItemImage';
import { cn, needsBorder } from '../../lib/utils';

const WEATHER_ICONS: Record<WeatherIcon, typeof Sun> = {
  clear: Sun,
  clouds: Cloud,
  rain: CloudRain,
  drizzle: CloudDrizzle,
  storm: CloudLightning,
  snow: Snowflake,
  mist: CloudFog,
};

const SOURCE_LABEL: Record<Outfit['source'], string> = {
  gemini: 'Gemini AI',
  rules: 'Rules engine',
  local: 'Offline',
};

function WeatherBlock({ weather, city }: { weather: Weather | null; city: string }) {
  const Icon = weather ? WEATHER_ICONS[weather.icon] ?? Cloud : Cloud;
  return (
    <div className="flex items-center gap-4">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
        <Icon size={26} strokeWidth={1.75} />
      </div>
      <div>
        <p className="flex items-center gap-1 text-xs text-muted">
          <MapPin size={12} strokeWidth={1.75} />
          {weather?.city ?? city}
        </p>
        {weather ? (
          weather.is_live && weather.temp_c !== null ? (
            <p className="mt-0.5">
              <span className="heading-serif text-4xl">{Math.round(weather.temp_c)}&deg;C</span>
              <span className="ml-2 text-sm text-muted capitalize">{weather.condition}</span>
            </p>
          ) : (
            <p className="mt-0.5 text-sm font-medium text-muted">Weather unavailable</p>
          )
        ) : (
          <div className="skeleton mt-1 h-8 w-32" />
        )}
      </div>
    </div>
  );
}

function Slot({ item, label }: { item: WardrobeItem; label: string }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      className="group relative"
      title={item.name}
    >
      <ItemImage
        src={item.image_url}
        alt={item.name}
        category={item.category}
        type={item.type}
        colorHex={item.color_hex}
        className="aspect-square w-full rounded-xl border border-line"
      />
      <span className="absolute bottom-1.5 left-1.5 rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] font-medium text-ink-soft backdrop-blur">
        {label}
      </span>
    </motion.div>
  );
}

export default function TodaysLook() {
  const { items, stats, city, weather, openInStudio, logWear, toast } = useApp();
  const [outfit, setOutfit] = useState<Outfit | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [variant, setVariant] = useState(0);
  const [worn, setWorn] = useState(false);

  const cleanKey = useMemo(
    () =>
      items
        .filter((i) => i.status === 'Clean')
        .map((i) => i.id)
        .join(','),
    [items],
  );
  const hasClean = stats.clean > 0;

  useEffect(() => {
    if (!city || !items.length || !hasClean) {
      setOutfit(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setWorn(false);
    let gender: StyleGender = 'women';
    try {
      if (window.localStorage.getItem(STORAGE_KEYS.gender) === 'men') gender = 'men';
    } catch {
      /* ignore */
    }
    api
      .recommend({ occasion: 'College / Everyday', mood: 'Minimal & Clean', adapt_weather: true, city, variant, gender })
      .then((o) => {
        if (!cancelled) setOutfit(o);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // items identity changes on every wear log; only re-run when the clean set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, variant, cleanKey, hasClean]);

  const pieces: { item: WardrobeItem; label: string }[] = [];
  if (outfit) {
    if (outfit.top) pieces.push({ item: outfit.top, label: 'Top' });
    if (outfit.outerwear) pieces.push({ item: outfit.outerwear, label: 'Layer' });
    if (outfit.bottom) pieces.push({ item: outfit.bottom, label: 'Bottom' });
    if (outfit.footwear) pieces.push({ item: outfit.footwear, label: 'Shoes' });
    outfit.accessories.forEach((a) => pieces.push({ item: a, label: a.type }));
  }

  const wearToday = async () => {
    if (!outfit || worn) return;
    const ids = pieces.map((p) => p.item.id);
    await logWear(ids);
    setWorn(true);
    toast(`Logged ${ids.length} pieces as worn today`, 'success');
  };

  const w = outfit?.weather ?? weather;

  return (
    <section aria-labelledby="look-title">
      <div className="mb-5">
        <p className="eyebrow">One-Click Today&rsquo;s Look</p>
        <h2 id="look-title" className="heading-serif mt-1 text-3xl sm:text-4xl">
          Dressed for <span className="italic">today</span>
        </h2>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-ivory/60 px-5 py-4 sm:px-6">
          <WeatherBlock weather={w} city={city} />
          <p className="max-w-xs text-xs leading-relaxed text-muted">
            {w && w.is_live && w.feels_like_c !== null
              ? `Feels like ${Math.round(w.feels_like_c)}°C · ${w.description}. `
              : w && !w.is_live
                ? 'Live weather unavailable. '
                : ''}
            Styled from your clean pieces only.
          </p>
        </div>

        <div className="p-5 sm:p-6">
          {!hasClean && items.length > 0 ? (
            <div className="flex flex-col items-center py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                <Wand2 size={20} strokeWidth={1.75} />
              </div>
              <h3 className="heading-serif mt-4 text-2xl">Nothing clean to style</h3>
              <p className="mt-1 max-w-sm text-sm text-muted">
                Everything is in the laundry. Mark a few pieces clean and a fresh look will appear here.
              </p>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center py-10 text-center">
              <h3 className="heading-serif text-2xl">Your closet is empty</h3>
              <p className="mt-1 max-w-sm text-sm text-muted">Scan a few pieces to unlock outfit suggestions.</p>
            </div>
          ) : loading || (!outfit && !failed) ? (
            <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]" aria-busy="true">
              <div className="grid grid-cols-3 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="skeleton aspect-square" />
                ))}
              </div>
              <div className="space-y-3">
                <div className="skeleton h-8 w-3/4" />
                <div className="skeleton h-4 w-full" />
                <div className="skeleton h-4 w-5/6" />
                <div className="skeleton mt-6 h-10 w-48" />
              </div>
            </div>
          ) : failed || !outfit ? (
            <div className="py-10 text-center">
              <p className="text-sm text-muted">We could not put a look together just now.</p>
              <button type="button" className="btn-secondary btn-sm mt-4" onClick={() => setVariant((v) => v + 1)}>
                <Shuffle size={14} strokeWidth={1.75} />
                Try again
              </button>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={outfit.id + variant}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:gap-8"
              >
                <div className="grid grid-cols-3 content-start gap-3">
                  {pieces.map((p) => (
                    <Slot key={p.item.id} item={p.item} label={p.label} />
                  ))}
                </div>

                <div className="flex flex-col">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge-ai">
                      <Sparkles size={12} strokeWidth={1.75} />
                      {SOURCE_LABEL[outfit.source]}
                    </span>
                    <span className="chip !text-[11px]">
                      {outfit.rating.score.toFixed(1)} / 10
                    </span>
                  </div>
                  <h3 className="heading-serif mt-3 text-3xl leading-tight sm:text-4xl">{outfit.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{outfit.rationale}</p>

                  <div className="mt-4 flex items-center gap-2" aria-label="Colour palette">
                    {outfit.rating.harmony.palette.map((c, i) => (
                      <span
                        key={`${c.hex}-${i}`}
                        title={c.name}
                        className={cn(
                          'h-6 w-6 rounded-full shadow-sm ring-2 ring-white',
                          needsBorder(c.hex) && 'border border-line',
                        )}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <span className="ml-1 text-xs text-muted">{outfit.rating.harmony.scheme}</span>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-2.5 md:mt-auto md:pt-6">
                    <button type="button" className="btn-primary" onClick={() => openInStudio(outfit)}>
                      <Sparkles size={16} strokeWidth={1.75} />
                      Open in Try-On Studio
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => setVariant((v) => v + 1)}>
                      <Shuffle size={16} strokeWidth={1.75} />
                      Shuffle
                    </button>
                    <button
                      type="button"
                      className={cn('btn-secondary', worn && '!border-sage-100 !bg-sage-50 !text-sage-700')}
                      onClick={() => void wearToday()}
                      disabled={worn}
                    >
                      <Check size={16} strokeWidth={1.75} />
                      {worn ? 'Worn today' : 'Wear today'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>
    </section>
  );
}
