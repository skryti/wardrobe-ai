import { Check, RotateCcw } from 'lucide-react';
import type { Fit, WardrobeItem } from '../../types';
import { cn, isOuterwear, needsBorder } from '../../lib/utils';
import ItemImage from '../common/ItemImage';

export interface DiySelection {
  top: string | null;
  layer: string | null;
  bottom: string | null;
  footwear: string | null;
  accessories: string[];
}

export const EMPTY_SELECTION: DiySelection = { top: null, layer: null, bottom: null, footwear: null, accessories: [] };

export function selectionIds(s: DiySelection): string[] {
  return [s.top, s.layer, s.bottom, s.footwear, ...s.accessories].filter((x): x is string => Boolean(x));
}

const STUDIO_FITS: { value: Fit; label: string }[] = [
  { value: 'fitted', label: 'Fitted' },
  { value: 'regular', label: 'Regular' },
  { value: 'oversized', label: 'Oversized' },
];

interface GroupProps {
  title: string;
  hint?: string;
  items: WardrobeItem[];
  selected: string[];
  onToggle: (id: string) => void;
  multiMax?: number;
}

function CategoryGroup({ title, hint, items, selected, onToggle, multiMax }: GroupProps) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-ink">
          {title}
          {hint && <span className="ml-1.5 text-xs font-normal text-muted">({hint})</span>}
        </p>
        {selected.length > 0 && (
          <span className="text-[11px] font-medium text-accent-700">{selected.length} selected</span>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
          No {title.toLowerCase()} in this collection yet.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {items.map((it) => {
            const active = selected.includes(it.id);
            const laundry = it.status === 'In Laundry';
            const capped = !active && multiMax !== undefined && selected.length >= multiMax;
            const disabled = laundry || capped;
            return (
              <button
                key={it.id}
                type="button"
                disabled={disabled}
                onClick={() => onToggle(it.id)}
                aria-pressed={active}
                aria-label={`${it.name}${laundry ? ' (in laundry)' : ''}`}
                title={laundry ? `${it.name} — in laundry` : it.name}
                className={cn(
                  'group relative overflow-hidden rounded-xl border bg-surface text-left transition-all duration-200',
                  active
                    ? 'border-accent ring-2 ring-accent/60 shadow-glow'
                    : 'border-line hover:-translate-y-0.5 hover:shadow-soft',
                  disabled && 'cursor-not-allowed opacity-45 hover:translate-y-0 hover:shadow-none',
                )}
              >
                <div className="relative aspect-square w-full bg-white">
                  <ItemImage
                    src={it.image_url}
                    alt={it.name}
                    category={it.category}
                    type={it.type}
                    colorHex={it.color_hex}
                    className="h-full w-full"
                    contain
                  />
                  {laundry && (
                    <span className="absolute inset-x-1.5 bottom-1.5 rounded-md bg-amber-50/95 px-1.5 py-0.5 text-center text-[9px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-amber-100">
                      In Laundry
                    </span>
                  )}
                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white shadow">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div className="border-t border-line px-2.5 py-2">
                  <p className="truncate text-[11px] font-semibold text-ink">{it.name}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] text-muted">
                    <span
                      className={cn('h-2 w-2 shrink-0 rounded-full', needsBorder(it.color_hex) && 'ring-1 ring-gray-300')}
                      style={{ backgroundColor: it.color_hex }}
                    />
                    {it.color}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface Props {
  items: WardrobeItem[];
  selection: DiySelection;
  onChange: (s: DiySelection) => void;
  fit: Fit;
  onFit: (f: Fit) => void;
  onClearAll?: () => void;
}

/** Left-column visual wardrobe selector + 1-row Garment Fit selector. */
export default function DiyPicker({ items, selection, onChange, fit, onFit, onClearAll }: Props) {
  const tops = items.filter((i) => i.category === 'Tops' && !isOuterwear(i));
  const bottoms = items.filter((i) => i.category === 'Bottoms');
  const outerwear = items.filter((i) => i.category === 'Tops' && isOuterwear(i));
  const accessories = items.filter((i) => i.category === 'Accessories');
  const footwear = items.filter((i) => i.category === 'Footwear');

  const set = (patch: Partial<DiySelection>) => onChange({ ...selection, ...patch });
  const toggleSingle = (key: 'top' | 'layer' | 'bottom' | 'footwear') => (id: string) =>
    set({ [key]: selection[key] === id ? null : id } as Partial<DiySelection>);

  const totalPicked = selectionIds(selection).length;

  return (
    <section className="card p-5 sm:p-6" aria-label="Pick your outfit from your wardrobe">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Step 1 · Your Wardrobe</p>
          <h2 className="heading-serif mt-1 text-3xl">Pick your outfit</h2>
          <p className="mt-1 text-xs text-muted">Click items below to build your exact combination.</p>
        </div>
        {totalPicked > 0 && onClearAll && (
          <button type="button" onClick={onClearAll} className="btn-ghost btn-sm shrink-0 text-xs">
            <RotateCcw size={13} strokeWidth={1.75} /> Clear ({totalPicked})
          </button>
        )}
      </div>

      {/* Simple 1-row Garment Fit selector */}
      <div className="mt-5 rounded-2xl border border-line bg-ivory/60 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">Garment Fit</span>
          <span className="text-[11px] text-muted">Controls how items drape</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Garment fit">
          {STUDIO_FITS.map((opt) => {
            const active = fit === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onFit(opt.value)}
                className={cn(
                  'rounded-xl py-2 text-xs font-semibold transition-all',
                  active ? 'bg-ink text-white shadow-soft' : 'border border-line bg-surface text-muted hover:text-ink',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 space-y-6">
        <CategoryGroup
          title="Tops"
          items={tops}
          selected={selection.top ? [selection.top] : []}
          onToggle={toggleSingle('top')}
        />
        <CategoryGroup
          title="Bottoms"
          items={bottoms}
          selected={selection.bottom ? [selection.bottom] : []}
          onToggle={toggleSingle('bottom')}
        />
        <CategoryGroup
          title="Outerwear / Coats"
          hint="optional"
          items={outerwear}
          selected={selection.layer ? [selection.layer] : []}
          onToggle={toggleSingle('layer')}
        />
        <CategoryGroup
          title="Watches & Jewelry"
          hint="up to 3"
          items={accessories}
          selected={selection.accessories}
          multiMax={3}
          onToggle={(id) =>
            set({
              accessories: selection.accessories.includes(id)
                ? selection.accessories.filter((a) => a !== id)
                : [...selection.accessories, id],
            })
          }
        />
        <CategoryGroup
          title="Footwear"
          items={footwear}
          selected={selection.footwear ? [selection.footwear] : []}
          onToggle={toggleSingle('footwear')}
        />
      </div>
    </section>
  );
}
