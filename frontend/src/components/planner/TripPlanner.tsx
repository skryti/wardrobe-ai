import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, Cpu, Lightbulb, MapPin, Minus, Plus, Snowflake, Sparkles, Sun,
  Wand2,
} from 'lucide-react';
import type { PackingPlan, WeatherIcon, WardrobeItem } from '../../types';
import { cn } from '../../lib/utils';
import { pageMotion, staggerContainer, staggerItem } from '../../lib/motion';
import { api } from '../../services/api';
import { useApp } from '../../store/AppContext';
import ItemImage from '../common/ItemImage';
import { sleep } from '../upload/samples';

const PRESETS: { label: string; days: number; city?: string }[] = [
  { label: '3-day college tech fest', days: 3 },
  { label: '2-day family wedding', days: 2 },
  { label: 'Weekend getaway to Goa', days: 3, city: 'Goa' },
  { label: '1-day job interview in Delhi', days: 1, city: 'Delhi' },
];

const WEATHER_ICONS: Record<WeatherIcon, typeof Sun> = {
  clear: Sun,
  clouds: Cloud,
  rain: CloudRain,
  drizzle: CloudDrizzle,
  storm: CloudLightning,
  snow: Snowflake,
  mist: CloudFog,
};

function PlanSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="space-y-3">
        <div className="skeleton h-10 w-2/3" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-4/5" />
      </div>
      <div className="card space-y-3 p-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="skeleton h-14 w-14 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-1/2" />
              <div className="skeleton h-3 w-1/4" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="skeleton h-36" />
        <div className="skeleton h-36" />
      </div>
    </div>
  );
}

export default function TripPlanner() {
  const { city: homeCity, toast } = useApp();
  const [description, setDescription] = useState('');
  const [city, setCity] = useState(homeCity);
  const [days, setDays] = useState(3);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<PackingPlan | null>(null);
  const [packed, setPacked] = useState<Record<string, boolean>>({});

  const byId = useMemo(() => {
    const m = new Map<string, WardrobeItem>();
    plan?.items.forEach((i) => m.set(i.id, i));
    return m;
  }, [plan]);

  const packedCount = plan ? plan.items.filter((i) => packed[i.id]).length : 0;
  const canBuild = description.trim().length > 2 && !loading;

  const build = async () => {
    if (!canBuild) return;
    setLoading(true);
    setPlan(null);
    setPacked({});
    try {
      const [res] = await Promise.all([
        api.planTrip({ description: description.trim(), city: city.trim() || homeCity, days }),
        sleep(900),
      ]);
      setPlan(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not build your capsule. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const WeatherGlyph = plan?.weather ? WEATHER_ICONS[plan.weather.icon] ?? Cloud : Cloud;

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <section className="lg:col-span-4" aria-label="Trip details">
        <div className="card space-y-6 p-5 sm:p-6 lg:sticky lg:top-24">
          <div>
            <label className="label" htmlFor="trip-desc">Trip or event</label>
            <textarea
              id="trip-desc"
              rows={3}
              className="input resize-none"
              placeholder="3-day college tech fest"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={cn('chip transition hover:border-accent-200 hover:text-accent-700', description === p.label && 'border-accent-200 bg-accent-50 text-accent-700')}
                  onClick={() => {
                    setDescription(p.label);
                    setDays(p.days);
                    setCity(p.city ?? homeCity);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="trip-city">Destination city</label>
            <div className="relative">
              <MapPin size={16} strokeWidth={1.75} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input id="trip-city" className="input pl-10" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="label !mb-0" htmlFor="trip-days">Days</label>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Fewer days" className="btn-secondary btn-sm !p-1.5" onClick={() => setDays((d) => Math.max(1, d - 1))}>
                  <Minus size={14} strokeWidth={1.75} />
                </button>
                <span className="w-6 text-center text-sm font-semibold tabular-nums">{days}</span>
                <button type="button" aria-label="More days" className="btn-secondary btn-sm !p-1.5" onClick={() => setDays((d) => Math.min(10, d + 1))}>
                  <Plus size={14} strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <input id="trip-days" type="range" min={1} max={10} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-full" />
          </div>

          <button type="button" className="btn-primary w-full py-3" disabled={!canBuild} onClick={build}>
            <Wand2 size={16} strokeWidth={1.75} /> {loading ? 'Building capsule…' : 'Build Capsule'}
          </button>
          <p className="text-xs leading-relaxed text-muted">
            Only items marked <span className="font-semibold text-sage-700">Clean</span> are used, so nothing from the laundry ends up in your bag.
          </p>
        </div>
      </section>

      <section className="lg:col-span-8" aria-live="polite">
        <AnimatePresence mode="wait">
          {loading && (
            <motion.div key="loading" {...pageMotion}>
              <PlanSkeleton />
            </motion.div>
          )}

          {!loading && !plan && (
            <motion.div key="empty" {...pageMotion} className="card-muted flex min-h-[340px] flex-col items-center justify-center px-8 py-16 text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-50 text-accent">
                <Sparkles size={24} strokeWidth={1.75} />
              </div>
              <h3 className="heading-serif text-2xl sm:text-3xl">Pack less, wear more</h3>
              <p className="mt-2 max-w-md text-sm text-muted">
                Describe your trip and we will assemble a capsule from your clean wardrobe, with a day-by-day outfit for each day.
              </p>
            </motion.div>
          )}

          {!loading && plan && (
            <motion.div key="plan" {...pageMotion} className="space-y-8">
              <div>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="badge-ai"><Cpu size={12} strokeWidth={1.75} />{plan.source === 'gemini' ? 'Gemini' : plan.source === 'rules' ? 'Rules engine' : 'On-device engine'}</span>
                  {plan.weather && plan.weather.is_live && plan.weather.temp_c !== null && (
                    <span className="chip">
                      <WeatherGlyph size={14} strokeWidth={1.75} className="text-amber-600" />
                      {plan.weather.city} · {Math.round(plan.weather.temp_c)}°C {plan.weather.condition}
                    </span>
                  )}
                </div>
                <h2 className="heading-serif text-3xl sm:text-4xl">{plan.title}</h2>
                <p className="mt-2 max-w-2xl text-base text-muted">{plan.summary}</p>
              </div>

              <div className="card p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="eyebrow mb-1">Capsule checklist</p>
                    <p className="text-sm font-medium text-ink-soft">
                      {plan.items.length} pieces → {plan.outfits.length} outfits
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-ink">
                    {packedCount} / {plan.items.length} packed
                  </span>
                </div>
                <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-ivory">
                  <motion.div
                    className="h-full rounded-full bg-sage"
                    animate={{ width: `${plan.items.length ? (packedCount / plan.items.length) * 100 : 0}%` }}
                    transition={{ type: 'spring', stiffness: 160, damping: 22 }}
                  />
                </div>
                <motion.ul variants={staggerContainer} initial="hidden" animate="show" className="divide-y divide-line">
                  {plan.items.map((it) => {
                    const on = !!packed[it.id];
                    return (
                      <motion.li key={it.id} variants={staggerItem}>
                        <label className="flex cursor-pointer items-center gap-4 py-3">
                          <ItemImage
                            src={it.image_url}
                            alt={it.name}
                            category={it.category}
                            type={it.type}
                            colorHex={it.color_hex}
                            className="h-14 w-14 shrink-0 rounded-xl border border-line"
                          />
                          <span className="min-w-0 flex-1">
                            <span className={cn('block truncate text-sm font-semibold transition', on && 'text-muted line-through')}>{it.name}</span>
                            <span className="block text-xs text-muted">{it.category} · {it.type}</span>
                          </span>
                          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => setPacked((p) => ({ ...p, [it.id]: !p[it.id] }))}
                              aria-label={`Mark ${it.name} as packed`}
                              className="peer absolute inset-0 cursor-pointer appearance-none rounded-lg border border-line bg-surface transition checked:border-sage checked:bg-sage"
                            />
                            <motion.span
                              initial={false}
                              animate={{ scale: on ? 1 : 0, opacity: on ? 1 : 0 }}
                              transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                              className="pointer-events-none relative text-white"
                            >
                              <Check size={14} strokeWidth={3} />
                            </motion.span>
                          </span>
                        </label>
                      </motion.li>
                    );
                  })}
                </motion.ul>
              </div>

              <div>
                <p className="eyebrow mb-1.5">Day by day</p>
                <h3 className="heading-serif mb-4 text-2xl sm:text-3xl">Outfit plan</h3>
                <motion.div variants={staggerContainer} initial="hidden" animate="show" className="grid gap-4 sm:grid-cols-2">
                  {plan.outfits.map((o) => {
                    const pieces = o.item_ids.map((id) => byId.get(id)).filter((x): x is WardrobeItem => !!x);
                    return (
                      <motion.article key={`${o.day}-${o.label}`} variants={staggerItem} className="card card-hover p-5">
                        <p className="eyebrow text-accent-700">Day {o.day}</p>
                        <h4 className="mt-1 text-sm font-semibold">{o.label.replace(/^Day\s*\d+\s*[·:\-–]?\s*/i, '') || o.label}</h4>
                        <div className="mt-4 flex flex-wrap gap-2">
                          {pieces.map((p) => (
                            <ItemImage
                              key={p.id}
                              src={p.image_url}
                              alt={p.name}
                              category={p.category}
                              type={p.type}
                              colorHex={p.color_hex}
                              contain
                              className="h-14 w-14 shrink-0 rounded-xl border border-line"
                            />
                          ))}
                        </div>
                        <p className="mt-4 text-xs leading-relaxed text-muted">{o.note}</p>
                      </motion.article>
                    );
                  })}
                </motion.div>
              </div>

              {plan.tips.length > 0 && (
                <div className="card-muted p-5 sm:p-6">
                  <p className="eyebrow mb-3 flex items-center gap-1.5"><Lightbulb size={13} strokeWidth={1.75} className="text-amber-600" />Packing tips</p>
                  <ul className="space-y-2">
                    {plan.tips.map((t) => (
                      <li key={t} className="flex gap-2.5 text-sm text-ink-soft">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="flex items-center gap-1.5 text-xs text-sage-700">
                <Check size={13} strokeWidth={2.5} /> Built only from items currently marked Clean.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
