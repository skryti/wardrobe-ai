import { motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import type { Category, DetectedItem, Fit, Formality, Gender, Occasion, Season } from '../../types';
import { CATEGORIES, FIT_LABELS, FITS, FORMALITIES, GENDERS, ITEM_TYPES, OCCASIONS, SEASONS } from '../../types';
import { cn, needsBorder } from '../../lib/utils';
import { staggerItem } from '../../lib/motion';
import ItemImage from '../common/ItemImage';

interface DetectedItemCardProps {
  item: DetectedItem;
  fallbackImage: string | null;
  included: boolean;
  hovered: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<DetectedItem>) => void;
  onRemove: () => void;
  onHover: (id: string | null) => void;
}

export default function DetectedItemCard({
  item,
  fallbackImage,
  included,
  hovered,
  onToggle,
  onChange,
  onRemove,
  onHover,
}: DetectedItemCardProps) {
  const id = item.temp_id;
  const types = ITEM_TYPES[item.category].includes(item.type) ? ITEM_TYPES[item.category] : [...ITEM_TYPES[item.category], item.type];
  const pct = Math.round(item.confidence * 100);

  const setCategory = (category: Category) => {
    const type = ITEM_TYPES[category].includes(item.type) ? item.type : ITEM_TYPES[category][0];
    onChange({ category, type });
  };

  return (
    <motion.div
      layout
      variants={staggerItem}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
      onMouseEnter={() => onHover(id)}
      onMouseLeave={() => onHover(null)}
      onFocusCapture={() => onHover(id)}
      onBlurCapture={() => onHover(null)}
      className={cn(
        'card relative p-4 transition-all duration-300 sm:p-5',
        hovered && 'border-accent-200 shadow-lift',
        !included && 'opacity-60',
      )}
    >
      <div className="flex items-start gap-4">
        <div className="shrink-0 space-y-2">
          <ItemImage
            src={item.image_url ?? fallbackImage}
            alt={item.name}
            category={item.category}
            type={item.type}
            colorHex={item.color_hex}
            className="h-24 w-24 rounded-xl border border-line sm:h-28 sm:w-28"
          />
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft">
            <span className="relative flex h-5 w-5 items-center justify-center">
              <input
                type="checkbox"
                checked={included}
                onChange={onToggle}
                className="peer absolute inset-0 h-5 w-5 cursor-pointer appearance-none rounded-md border border-line bg-surface transition checked:border-accent checked:bg-accent"
              />
              <Check size={13} strokeWidth={3} className="pointer-events-none relative text-white opacity-0 peer-checked:opacity-100" />
            </span>
            Include
          </label>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <label className="label" htmlFor={`${id}-name`}>Name</label>
              <input
                id={`${id}-name`}
                className="input font-semibold"
                value={item.name}
                onChange={(e) => onChange({ name: e.target.value })}
              />
            </div>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${item.name}`}
              className="btn-ghost -mr-1.5 mt-5 shrink-0 rounded-lg p-1.5"
            >
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
            <div>
              <label className="label" htmlFor={`${id}-cat`}>Category</label>
              <select id={`${id}-cat`} className="select" value={item.category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${id}-type`}>Type</label>
              <select id={`${id}-type`} className="select" value={item.type} onChange={(e) => onChange({ type: e.target.value })}>
                {types.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="col-span-2 md:col-span-1">
              <label className="label" htmlFor={`${id}-color`}>Color</label>
              <div className="flex items-center gap-2">
                <input
                  id={`${id}-color`}
                  className="input min-w-0"
                  value={item.color}
                  onChange={(e) => onChange({ color: e.target.value })}
                />
                <label
                  className={cn(
                    'relative block h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-xl border',
                    needsBorder(item.color_hex) ? 'border-gray-300' : 'border-line',
                  )}
                  style={{ backgroundColor: item.color_hex }}
                  title={`Pick color (${item.color_hex})`}
                >
                  <span className="sr-only">Pick exact color for {item.name}</span>
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(item.color_hex) ? item.color_hex : '#888888'}
                    onChange={(e) => onChange({ color_hex: e.target.value.toUpperCase() })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="label" htmlFor={`${id}-form`}>Style</label>
              <select id={`${id}-form`} className="select" value={item.formality} onChange={(e) => onChange({ formality: e.target.value as Formality })}>
                {FORMALITIES.map((f) => <option key={f}>{f}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${id}-season`}>Season</label>
              <select id={`${id}-season`} className="select" value={item.season} onChange={(e) => onChange({ season: e.target.value as Season })}>
                {SEASONS.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="col-span-2 md:col-span-1">
              <label className="label" htmlFor={`${id}-occ`}>Occasion</label>
              <select id={`${id}-occ`} className="select" value={item.occasion} onChange={(e) => onChange({ occasion: e.target.value as Occasion })}>
                {OCCASIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${id}-fit`}>Fit</label>
              <select id={`${id}-fit`} className="select" value={item.fit} onChange={(e) => onChange({ fit: e.target.value as Fit })}>
                {FITS.map((f) => <option key={f} value={f}>{FIT_LABELS[f]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`${id}-gender`}>Collection</label>
              <select id={`${id}-gender`} className="select capitalize" value={item.gender} onChange={(e) => onChange({ gender: e.target.value as Gender })}>
                {GENDERS.map((g) => <option key={g} value={g}>{g === 'women' ? "Women's" : g === 'men' ? "Men's" : 'Unisex'}</option>)}
              </select>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label flex justify-between" htmlFor={`${id}-warmth`}>
                <span>Warmth</span>
                <span className="text-muted">{item.warmth} / 5</span>
              </label>
              <input
                id={`${id}-warmth`}
                type="range"
                min={0}
                max={5}
                step={1}
                value={item.warmth}
                onChange={(e) => onChange({ warmth: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <p className="label flex justify-between">
                <span>AI confidence</span>
                <span className="text-muted">{pct}%</span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-ivory" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Detection confidence">
                <motion.div
                  className={cn('h-full rounded-full', pct >= 75 ? 'bg-sage' : pct >= 50 ? 'bg-amber' : 'bg-muted-light')}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.8, ease: 'easeOut', delay: 0.2 }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
