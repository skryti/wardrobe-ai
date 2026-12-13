import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, History, Plus, Shirt, Trash2, X } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { backdropVariants, drawerVariants } from '../../lib/motion';
import { formatRelative } from '../../lib/utils';
import { CATEGORIES, FIT_LABELS, FITS, FORMALITIES, GENDERS, ITEM_TYPES, OCCASIONS, SEASONS } from '../../types';
import type { Category, Fit, Formality, Gender, ItemUpdate, Occasion, Season, WardrobeItem } from '../../types';
import ItemImage from '../common/ItemImage';
import StatusSwitch from './StatusSwitch';

interface Draft {
  name: string;
  category: Category;
  type: string;
  color: string;
  color_hex: string;
  season: Season;
  occasion: Occasion;
  formality: Formality;
  warmth: number;
  fit: Fit;
  gender: Gender;
}

const toDraft = (i: WardrobeItem): Draft => ({
  name: i.name,
  category: i.category,
  type: i.type,
  color: i.color,
  color_hex: i.color_hex,
  season: i.season,
  occasion: i.occasion,
  formality: i.formality,
  warmth: i.warmth,
  fit: i.fit ?? 'regular',
  gender: i.gender ?? 'unisex',
});

export default function ItemDrawer({ item, onClose }: { item: WardrobeItem | null; onClose: () => void }) {
  const { updateItem, toggleStatus, logWear, deleteItem, toast } = useApp();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [bump, setBump] = useState(0);
  const [saving, setSaving] = useState(false);

  const itemId = item?.id ?? null;
  useEffect(() => {
    setDraft(item ? toDraft(item) : null);
    setConfirmDelete(false);
    // reset only when a different item is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  useEffect(() => {
    if (!itemId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [itemId, onClose]);

  const dirty = useMemo(() => {
    if (!item || !draft) return false;
    const base = toDraft(item);
    return (Object.keys(base) as (keyof Draft)[]).some((k) => base[k] !== draft[k]);
  }, [item, draft]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  const typeOptions = useMemo(() => {
    if (!draft) return [];
    const base = ITEM_TYPES[draft.category];
    return base.includes(draft.type) ? base : [draft.type, ...base];
  }, [draft]);

  const save = async () => {
    if (!item || !draft || !dirty) return;
    setSaving(true);
    const patch: ItemUpdate = { ...draft, name: draft.name.trim() || item.name };
    await updateItem(item.id, patch);
    setSaving(false);
    toast('Changes saved', 'success');
  };

  const wear = async () => {
    if (!item) return;
    await logWear([item.id]);
    setBump((b) => b + 1);
    toast(`Logged a wear for ${item.name}`, 'success');
  };

  const remove = async () => {
    if (!item) return;
    const name = item.name;
    onClose();
    await deleteItem(item.id);
    toast(`${name} removed from your wardrobe`, 'info');
  };

  return (
    <AnimatePresence>
      {item && draft && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Edit ${item.name}`}>
          <motion.div
            variants={backdropVariants}
            initial="hidden"
            animate="show"
            exit="exit"
            className="absolute inset-0 bg-ink/30 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.aside
            variants={drawerVariants}
            initial="hidden"
            animate="show"
            exit="exit"
            className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-surface shadow-lift"
          >
            <header className="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <p className="eyebrow">Item details</p>
                <p className="heading-serif text-2xl">{item.name}</p>
              </div>
              <button type="button" className="btn-ghost !p-2" onClick={onClose} aria-label="Close details">
                <X size={18} strokeWidth={1.75} />
              </button>
            </header>

            <div className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-5 py-5">
              <ItemImage
                src={item.image_url}
                alt={item.name}
                category={item.category}
                type={item.type}
                colorHex={item.color_hex}
                className="aspect-[4/5] w-full rounded-2xl border border-line"
              />

              <div className="card-muted flex items-center justify-between p-4">
                <div>
                  <p className="label !mb-1">Status</p>
                  <StatusSwitch status={item.status} name={item.name} onToggle={() => void toggleStatus(item.id)} />
                </div>
                <div className="flex gap-5 text-right">
                  <div>
                    <p className="label !mb-1">Worn</p>
                    <p className="relative text-sm font-semibold text-ink">
                      {item.wear_count}x
                      <AnimatePresence>
                        {bump > 0 && (
                          <motion.span
                            key={bump}
                            initial={{ opacity: 0, y: 0 }}
                            animate={{ opacity: [0, 1, 0], y: -18 }}
                            transition={{ duration: 0.9 }}
                            className="pointer-events-none absolute -top-1 right-0 text-xs font-bold text-sage-600"
                          >
                            +1
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </p>
                  </div>
                  <div>
                    <p className="label !mb-1">Last worn</p>
                    <p className="text-sm font-semibold text-ink">{formatRelative(item.last_worn)}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="d-name" className="label">Name</label>
                  <input id="d-name" className="input" value={draft.name} onChange={(e) => set('name', e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="d-cat" className="label">Category</label>
                    <select
                      id="d-cat"
                      className="select"
                      value={draft.category}
                      onChange={(e) => {
                        const c = e.target.value as Category;
                        setDraft((d) => (d ? { ...d, category: c, type: ITEM_TYPES[c][0] } : d));
                      }}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="d-type" className="label">Type</label>
                    <select id="d-type" className="select" value={draft.type} onChange={(e) => set('type', e.target.value)}>
                      {typeOptions.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="d-color" className="label">Color</label>
                  <div className="flex gap-2">
                    <input id="d-color" className="input" value={draft.color} onChange={(e) => set('color', e.target.value)} />
                    <input
                      type="color"
                      aria-label="Pick colour"
                      value={/^#[0-9a-fA-F]{6}$/.test(draft.color_hex) ? draft.color_hex : '#cccccc'}
                      onChange={(e) => set('color_hex', e.target.value.toUpperCase())}
                      className="h-[42px] w-12 shrink-0 cursor-pointer rounded-xl border border-line bg-surface p-1"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="d-season" className="label">Season</label>
                    <select id="d-season" className="select" value={draft.season} onChange={(e) => set('season', e.target.value as Season)}>
                      {SEASONS.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="d-form" className="label">Formality</label>
                    <select id="d-form" className="select" value={draft.formality} onChange={(e) => set('formality', e.target.value as Formality)}>
                      {FORMALITIES.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="d-occ" className="label">Occasion</label>
                  <select id="d-occ" className="select" value={draft.occasion} onChange={(e) => set('occasion', e.target.value as Occasion)}>
                    {OCCASIONS.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="d-fit" className="label">Fit</label>
                    <select id="d-fit" className="select" value={draft.fit} onChange={(e) => set('fit', e.target.value as Fit)}>
                      {FITS.map((f) => (
                        <option key={f} value={f}>{FIT_LABELS[f]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="d-gender" className="label">Collection</label>
                    <select id="d-gender" className="select" value={draft.gender} onChange={(e) => set('gender', e.target.value as Gender)}>
                      {GENDERS.map((g) => (
                        <option key={g} value={g}>{g === 'women' ? "Women's" : g === 'men' ? "Men's" : 'Unisex'}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="d-warm" className="label">
                    Warmth <span className="font-normal text-muted">· {draft.warmth} / 5</span>
                  </label>
                  <input
                    id="d-warm"
                    type="range"
                    min={0}
                    max={5}
                    step={1}
                    value={draft.warmth}
                    onChange={(e) => set('warmth', Number(e.target.value))}
                    className="w-full accent-accent"
                  />
                </div>
              </div>
            </div>

            <footer className="space-y-3 border-t border-line bg-surface px-5 py-4">
              <div className="flex gap-2.5">
                <button type="button" className="btn-primary flex-1" onClick={() => void save()} disabled={!dirty || saving}>
                  <Check size={16} strokeWidth={1.75} />
                  Save changes
                </button>
                <button type="button" className="btn-secondary" onClick={() => void wear()}>
                  <Plus size={16} strokeWidth={1.75} />
                  Log a wear
                </button>
              </div>
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  {dirty ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-amber" /> Unsaved changes
                    </>
                  ) : (
                    <>
                      <History size={13} strokeWidth={1.75} /> All changes saved
                    </>
                  )}
                </p>
                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted">Delete this piece?</span>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm bg-red-600 text-white hover:bg-red-700"
                      onClick={() => void remove()}
                    >
                      <Shirt size={14} strokeWidth={1.75} />
                      Yes, delete
                    </button>
                  </div>
                ) : (
                  <button type="button" className="btn-ghost btn-sm !text-red-600 hover:!bg-red-50" onClick={() => setConfirmDelete(true)}>
                    <Trash2 size={14} strokeWidth={1.75} />
                    Delete
                  </button>
                )}
              </div>
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
