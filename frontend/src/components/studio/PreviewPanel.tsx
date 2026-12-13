import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LayoutGrid, Shirt, Sparkles, UserRound } from 'lucide-react';
import type { Outfit } from '../../types';
import { pageMotion } from '../../lib/motion';
import TryOnPanel from '../tryon/TryOnPanel';
import FlatLayBoard from './FlatLayBoard';
import Segmented from './Segmented';

type Tab = 'board' | 'tryon';

interface Props {
  outfit: Outfit | null;
  loading: boolean;
  onGenerate: () => void;
  onDiy: () => void;
}

function EmptyState({ onGenerate, onDiy }: Pick<Props, 'onGenerate' | 'onDiy'>) {
  return (
    <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-ivory/50 px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-accent shadow-soft ring-1 ring-line">
        <Shirt size={26} strokeWidth={1.5} />
      </span>
      <h3 className="heading-serif mt-5 text-3xl">Nothing on the rail yet</h3>
      <p className="mt-2 max-w-sm text-sm text-muted">
        Let the stylist compose a look from your clean pieces, or switch to DIY and build one item by item.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onGenerate} className="btn-primary">
          <Sparkles size={16} strokeWidth={1.75} /> Generate AI Outfit
        </button>
        <button type="button" onClick={onDiy} className="btn-secondary">
          DIY Mix &amp; Match
        </button>
      </div>
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-7 shadow-soft" aria-busy="true" aria-label="Styling your look">
      <div className="skeleton h-3 w-40" />
      <div className="skeleton mt-3 h-10 w-3/5" />
      <div className="mt-5 flex h-[400px] gap-3 sm:h-[480px]">
        <div className="flex flex-1 flex-col gap-3">
          <div className="skeleton flex-[6]" />
          <div className="skeleton flex-[4]" />
        </div>
        <div className="skeleton flex-1" />
      </div>
      <div className="mt-5 flex gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-9 w-24" />
        ))}
      </div>
    </div>
  );
}

export default function PreviewPanel({ outfit, loading, onGenerate, onDiy }: Props) {
  const [tab, setTab] = useState<Tab>('board');
  return (
    <section className="card p-5 sm:p-6" aria-label="Outfit preview">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Preview</p>
          <h2 className="heading-serif mt-1 text-3xl">{tab === 'board' ? 'Flat-lay lookbook' : 'Virtual try-on'}</h2>
        </div>
        <Segmented
          layoutId="studio-preview-tab-pill"
          ariaLabel="Preview type"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'board', label: 'Flat-Lay Board', icon: <LayoutGrid size={14} strokeWidth={1.75} /> },
            { value: 'tryon', label: 'Try-On', icon: <UserRound size={14} strokeWidth={1.75} /> },
          ]}
        />
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} {...pageMotion}>
          {loading && !outfit ? (
            <BoardSkeleton />
          ) : !outfit ? (
            <EmptyState onGenerate={onGenerate} onDiy={onDiy} />
          ) : tab === 'board' ? (
            <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
              <FlatLayBoard outfit={outfit} />
            </div>
          ) : (
            <TryOnPanel outfit={outfit} />
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
