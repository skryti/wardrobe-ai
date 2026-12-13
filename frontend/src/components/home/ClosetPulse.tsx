import { motion } from 'framer-motion';
import { CheckCircle2, Shirt, Waves, Trophy } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { CATEGORIES } from '../../types';
import type { Category } from '../../types';
import ItemImage from '../common/ItemImage';
import CountUp from './CountUp';

const CAT_COLORS: Record<Category, string> = {
  Tops: 'bg-accent-400',
  Bottoms: 'bg-ink',
  Footwear: 'bg-amber-400',
  Accessories: 'bg-sage',
};

export default function ClosetPulse() {
  const { stats, setView } = useApp();
  const mw = stats.most_worn;

  return (
    <section aria-labelledby="pulse-title">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Closet Pulse</p>
          <h2 id="pulse-title" className="heading-serif mt-1 text-3xl sm:text-4xl">
            At a glance
          </h2>
        </div>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setView('wardrobe')}>
          Open wardrobe
        </button>
      </div>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <motion.div variants={staggerItem} className="card card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="label !mb-0">Total Items</span>
            <Shirt size={18} strokeWidth={1.75} className="text-muted" />
          </div>
          <CountUp value={stats.total} className="heading-serif mt-3 block text-5xl" />
          <div className="mt-4 flex h-1.5 overflow-hidden rounded-full bg-ivory" aria-hidden="true">
            {CATEGORIES.map((c) => (
              <div
                key={c}
                className={CAT_COLORS[c]}
                style={{ width: `${stats.total ? (stats.by_category[c] / stats.total) * 100 : 0}%` }}
              />
            ))}
          </div>
          <p className="mt-2 truncate text-[11px] text-muted">
            {CATEGORIES.map((c) => `${stats.by_category[c]} ${c.toLowerCase()}`).join(' · ')}
          </p>
        </motion.div>

        <motion.div variants={staggerItem} className="card card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="label !mb-0">Clean &amp; Ready</span>
            <CheckCircle2 size={18} strokeWidth={1.75} className="text-sage-600" />
          </div>
          <CountUp value={stats.clean} className="heading-serif mt-3 block text-5xl text-sage-700" />
          <p className="mt-4 text-xs text-muted">Available for today&rsquo;s look</p>
        </motion.div>

        <motion.div variants={staggerItem} className="card card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="label !mb-0">In Laundry</span>
            <Waves size={18} strokeWidth={1.75} className="text-amber-600" />
          </div>
          <CountUp value={stats.in_laundry} className="heading-serif mt-3 block text-5xl text-amber-600" />
          <p className="mt-4 text-xs text-muted">Skipped by the stylist until clean</p>
        </motion.div>

        <motion.div variants={staggerItem} className="card card-hover p-5">
          <div className="flex items-center justify-between">
            <span className="label !mb-0">Most Worn Piece</span>
            <Trophy size={18} strokeWidth={1.75} className="text-muted" />
          </div>
          {mw ? (
            <div className="mt-3 flex items-center gap-3">
              <ItemImage
                src={mw.image_url}
                alt={mw.name}
                category={mw.category}
                type={mw.type}
                colorHex={mw.color_hex}
                className="h-16 w-14 shrink-0 rounded-xl"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{mw.name}</p>
                <p className="mt-0.5 text-xs text-muted">Worn {mw.wear_count}x</p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">Log a wear to see your favourite piece.</p>
          )}
        </motion.div>
      </motion.div>
    </section>
  );
}
