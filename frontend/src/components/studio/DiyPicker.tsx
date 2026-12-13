import { Check, X } from 'lucide-react';
import type { WardrobeItem } from '../../types';
import { cn, isOuterwear } from '../../lib/utils';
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

interface RailProps {
  label: string;
  hint?: string;
  items: WardrobeItem[];
  selected: string[];
  onToggle: (id: string) => void;
  onClear?: () => void;
  multiMax?: number;
}

function Rail({ label, hint, items, selected, onToggle, onClear, multiMax }: RailProps) {
  const chosen = items.filter((i) => selected.includes(i.id));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">
            {label}
            {hint && <span className="ml-1.5 font-medium text-muted">{hint}</span>}
          </p>
          <p className="truncate text-xs text-muted">
            {chosen.length ? chosen.map((c) => c.name).join(' · ') : 'Nothing selected'}
          </p>
        </div>
        {onClear && chosen.length > 0 && (
          <button type="button" onClick={onClear} className="btn-ghost btn-sm shrink-0" aria-label={`Clear ${label}`}>
            <X size={13} strokeWidth={2} /> Clear
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
          No {label.toLowerCase()} in your closet yet.
        </p>
      ) : (
        <div className="scrollbar-thin -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-2 pt-1">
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
                  'group relative w-[74px] shrink-0 overflow-hidden rounded-xl border bg-surface text-left transition-all duration-200',
                  active ? 'border-accent ring-2 ring-accent/60 shadow-glow' : 'border-line hover:-translate-y-0.5 hover:shadow-soft',
                  disabled && 'cursor-not-allowed opacity-45 hover:translate-y-0 hover:shadow-none',
                )}
              >
                <ItemImage
                  src={it.image_url}
                  alt={it.name}
                  category={it.category}
                  type={it.type}
                  colorHex={it.color_hex}
                  className="h-[88px] w-full"
                  contain
                />
                {laundry && (
                  <span className="absolute inset-x-0 bottom-5 mx-1 rounded-md bg-amber-50/95 px-1 py-0.5 text-center text-[9px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-amber-100">
                    In Laundry
                  </span>
                )}
                {active && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
                <span className="block truncate px-1.5 py-1 text-[10px] font-medium text-ink-soft">{it.color}</span>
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
}

/** Slot-by-slot thumbnail rails for the DIY Mix & Match mode. */
export default function DiyPicker({ items, selection, onChange }: Props) {
  const tops = items.filter((i) => i.category === 'Tops' && !isOuterwear(i));
  const layers = items.filter((i) => i.category === 'Tops' && isOuterwear(i));
  const bottoms = items.filter((i) => i.category === 'Bottoms');
  const shoes = items.filter((i) => i.category === 'Footwear');
  const accs = items.filter((i) => i.category === 'Accessories');
  const set = (patch: Partial<DiySelection>) => onChange({ ...selection, ...patch });
  const toggleSingle = (key: 'top' | 'layer' | 'bottom' | 'footwear') => (id: string) =>
    set({ [key]: selection[key] === id ? null : id } as Partial<DiySelection>);

  return (
    <div className="mt-6 space-y-5 border-t border-line pt-5">
      <Rail label="Top" items={tops} selected={selection.top ? [selection.top] : []} onToggle={toggleSingle('top')} onClear={() => set({ top: null })} />
      <Rail label="Layer" hint="optional" items={layers} selected={selection.layer ? [selection.layer] : []} onToggle={toggleSingle('layer')} onClear={() => set({ layer: null })} />
      <Rail label="Bottom" items={bottoms} selected={selection.bottom ? [selection.bottom] : []} onToggle={toggleSingle('bottom')} onClear={() => set({ bottom: null })} />
      <Rail label="Footwear" items={shoes} selected={selection.footwear ? [selection.footwear] : []} onToggle={toggleSingle('footwear')} onClear={() => set({ footwear: null })} />
      <Rail
        label="Accessories"
        hint="up to 3"
        items={accs}
        selected={selection.accessories}
        multiMax={3}
        onToggle={(id) =>
          set({
            accessories: selection.accessories.includes(id)
              ? selection.accessories.filter((a) => a !== id)
              : [...selection.accessories, id],
          })
        }
        onClear={() => set({ accessories: [] })}
      />
    </div>
  );
}
