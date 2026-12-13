import { useCallback, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Search, SearchX, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { pillSpring, staggerContainer } from '../lib/motion';
import { cn } from '../lib/utils';
import type { Category, ItemStatus } from '../types';
import ItemCard from '../components/wardrobe/ItemCard';
import ItemDrawer from '../components/wardrobe/ItemDrawer';

type CatFilter = 'All' | Category;
type StatusFilter = 'All' | ItemStatus;

const CAT_FILTERS: { id: CatFilter; label: string }[] = [
  { id: 'All', label: 'All' },
  { id: 'Tops', label: 'Tops' },
  { id: 'Bottoms', label: 'Bottoms' },
  { id: 'Footwear', label: 'Footwear' },
  { id: 'Accessories', label: 'Accessories' },
];
const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'All', label: 'All' },
  { id: 'Clean', label: 'Clean' },
  { id: 'In Laundry', label: 'In Laundry' },
];

export default function WardrobeView() {
  const { items, itemsLoading, stats, toggleStatus } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatFilter>('All');
  const [status, setStatus] = useState<StatusFilter>('All');
  const [openId, setOpenId] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      items.filter((i) => {
        if (category !== 'All' && i.category !== category) return false;
        if (status !== 'All' && i.status !== status) return false;
        if (!q) return true;
        return [i.name, i.color, i.occasion, i.type, i.season].some((f) => f.toLowerCase().includes(q));
      }),
    [items, category, status, q],
  );

  const counts = (id: CatFilter) => (id === 'All' ? stats.total : stats.by_category[id]);
  const openItem = items.find((i) => i.id === openId) ?? null;
  const close = useCallback(() => setOpenId(null), []);
  const clearFilters = () => {
    setQuery('');
    setCategory('All');
    setStatus('All');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow">Digital Wardrobe</p>
          <h1 className="heading-serif mt-2 text-5xl sm:text-6xl">
            Your <span className="italic">collection</span>
          </h1>
          <p className="mt-3 text-sm text-muted">
            {stats.total} pieces &middot; {stats.clean} clean
            {stats.in_laundry > 0 && <> &middot; {stats.in_laundry} in laundry</>}
          </p>
        </div>
        <div className="relative w-full lg:w-80">
          <label htmlFor="wardrobe-search" className="sr-only">
            Search wardrobe
          </label>
          <Search size={16} strokeWidth={1.75} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            id="wardrobe-search"
            className="input !pl-10 !pr-10"
            placeholder="Search name, color, occasion, season"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:bg-ivory hover:text-ink"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </header>

      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <LayoutGroup id="cat">
          <div className="scrollbar-thin -mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Category">
            {CAT_FILTERS.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(c.id)}
                  className={cn(
                    'relative shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors',
                    active ? 'text-white' : 'text-muted hover:text-ink',
                  )}
                >
                  {active && (
                    <motion.span layoutId="category-pill" transition={pillSpring} className="absolute inset-0 rounded-full bg-ink" />
                  )}
                  <span className="relative z-10">
                    {c.label}
                    <span className={cn('ml-1.5 text-xs', active ? 'text-white/60' : 'text-muted-light')}>{counts(c.id)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        <LayoutGroup id="status">
          <div className="inline-flex shrink-0 self-start rounded-full border border-line bg-ivory p-1" role="tablist" aria-label="Status">
            {STATUS_FILTERS.map((s) => {
              const active = status === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatus(s.id)}
                  className={cn(
                    'relative rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                    active ? 'text-ink' : 'text-muted hover:text-ink',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="status-pill"
                      transition={pillSpring}
                      className="absolute inset-0 rounded-full bg-white shadow-soft"
                    />
                  )}
                  <span className="relative z-10">{s.label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      <div className="mt-8">
        {itemsLoading && items.length === 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-busy="true">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="skeleton aspect-[3/4] rounded-2xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="card-muted flex flex-col items-center px-6 py-16 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-muted shadow-soft">
              <SearchX size={20} strokeWidth={1.75} />
            </div>
            <h2 className="heading-serif mt-4 text-3xl">Nothing matches just yet</h2>
            <p className="mt-1 max-w-sm text-sm text-muted">
              {items.length === 0
                ? 'Your wardrobe is empty. Scan a piece to get started.'
                : 'Try a different word, or clear the filters to see everything you own.'}
            </p>
            {items.length > 0 && (
              <button type="button" className="btn-secondary mt-5" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            layout
            variants={staggerContainer}
            initial="hidden"
            animate="show"
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5"
          >
            <AnimatePresence initial={false}>
              {filtered.map((item) => (
                <ItemCard key={item.id} item={item} onOpen={setOpenId} onToggle={(id) => void toggleStatus(id)} />
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </div>

      <ItemDrawer item={openItem} onClose={close} />
    </div>
  );
}
