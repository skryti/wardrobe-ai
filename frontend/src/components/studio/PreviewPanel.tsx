import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LayoutGrid, Ruler, Shirt, Sparkles, UserRound } from 'lucide-react';
import type { BodyShape, Fit, Outfit, StyleGender } from '../../types';
import { FIT_LABELS } from '../../types';
import { pageMotion } from '../../lib/motion';
import TryOnPanel from '../tryon/TryOnPanel';
import FlatLayBoard from './FlatLayBoard';
import Segmented from './Segmented';

export type PreviewTab = 'tryon' | 'board';

interface Props {
  outfit: Outfit | null;
  gender: StyleGender;
  fitOverride: Fit | null;
  onFitOverride: (fit: Fit | null) => void;
  bodyShape: BodyShape;
  onBodyShape: (shape: BodyShape) => void;
  heightCm: number;
  onHeightCm: (cm: number) => void;
  waistIn: number;
  onWaistIn: (inches: number) => void;
  tab?: PreviewTab;
  onTab?: (t: PreviewTab) => void;
  tryOnTrigger?: number;
  loading: boolean;
  onGenerate: () => void;
  onDiy: () => void;
}

function proportionNote(outfit: Outfit, fit: Fit, bodyShape: BodyShape, heightCm: number): string {
  const topType = outfit.top?.type.toLowerCase() ?? '';
  const bottomType = outfit.bottom?.type.toLowerCase() ?? '';
  const shapeHint =
    bodyShape === 'petite' || heightCm < 162
      ? 'Clean vertical lines and defined waistlines keep your frame elongated.'
      : bodyShape === 'hourglass'
        ? 'Waist-balanced layering highlights natural proportions cleanly.'
        : bodyShape === 'athletic'
          ? 'Structured shoulders balanced with relaxed bottoms maintain clean movement.'
          : bodyShape === 'broad'
            ? 'Open-front vertical layers create an elongated, balanced torso line.'
            : 'Added fabric texture and layering build visual dimension seamlessly.';

  if (outfit.occasion === 'Ethnic / Festive' && /(kurta|kurti|palazzo)/.test(`${topType} ${bottomType}`)) {
    return `Traditional proportion: breathable longline drape pairs cleanly with fluid bottoms. ${shapeHint}`;
  }
  switch (fit) {
    case 'fitted':
      return `Tailored proportion: contoured shoulder seams and waist-hugging line. ${shapeHint}`;
    case 'oversized':
      return `Relaxed proportion: dropped shoulders, near-elbow sleeves, and a hip-covering hem. ${shapeHint}`;
    case 'extra-oversized':
      return `Boxy street drape: pronounced drop-shoulders and mid-thigh hem create statement volume. ${shapeHint}`;
    case 'regular':
    default:
      return `Mid-size balance: natural shoulder ease and versatile hem length. ${shapeHint}`;
  }
}

function EmptyState({ onGenerate, onDiy }: Pick<Props, 'onGenerate' | 'onDiy'>) {
  return (
    <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-ivory/50 px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-accent shadow-soft ring-1 ring-line">
        <Shirt size={26} strokeWidth={1.5} />
      </span>
      <h3 className="heading-serif mt-5 text-3xl">Nothing on the rail yet</h3>
      <p className="mt-2 max-w-sm text-sm text-muted">
        Let the stylist compose a look from your clean pieces, or switch to Build &amp; Try and pick pieces slot by slot.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onGenerate} className="btn-primary">
          <Sparkles size={16} strokeWidth={1.75} /> Generate AI Outfit
        </button>
        <button type="button" onClick={onDiy} className="btn-secondary">
          Build &amp; Try Look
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

export default function PreviewPanel({
  outfit,
  gender,
  fitOverride,
  onFitOverride,
  bodyShape,
  onBodyShape,
  heightCm,
  onHeightCm,
  waistIn,
  onWaistIn,
  tab: controlledTab,
  onTab,
  tryOnTrigger,
  loading,
  onGenerate,
  onDiy,
}: Props) {
  const [localTab, setLocalTab] = useState<PreviewTab>('tryon');
  const tab = controlledTab ?? localTab;
  const setTab = onTab ?? setLocalTab;

  const activeFit: Fit = fitOverride ?? outfit?.top?.fit ?? outfit?.outerwear?.fit ?? 'regular';
  const note = outfit ? proportionNote(outfit, activeFit, bodyShape, heightCm) : '';

  return (
    <section className="card p-5 sm:p-6" aria-label="Outfit preview">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">Preview</p>
          <h2 className="heading-serif mt-1 text-3xl">{tab === 'tryon' ? 'Model try-on' : 'Styled flat-lay board'}</h2>
        </div>
        <Segmented
          layoutId="studio-preview-tab-pill"
          ariaLabel="Preview type"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'tryon', label: 'Model Try-On', icon: <UserRound size={14} strokeWidth={1.75} /> },
            { value: 'board', label: 'Styled Flat-Lay Board', icon: <LayoutGrid size={14} strokeWidth={1.75} /> },
          ]}
        />
      </div>

      {outfit && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-line bg-ivory/70 px-3.5 py-2.5 text-xs text-ink-soft">
          <Ruler size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-accent" />
          <p className="leading-relaxed">
            <span className="font-semibold text-ink">{FIT_LABELS[activeFit]} silhouette · </span>
            {note}
          </p>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={tab} {...pageMotion}>
          {loading && !outfit ? (
            <BoardSkeleton />
          ) : !outfit ? (
            <EmptyState onGenerate={onGenerate} onDiy={onDiy} />
          ) : tab === 'board' ? (
            <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
              <FlatLayBoard outfit={outfit} fitNote={note} />
            </div>
          ) : (
            <TryOnPanel
              outfit={outfit}
              gender={gender}
              fitOverride={fitOverride}
              onFitOverride={onFitOverride}
              bodyShape={bodyShape}
              onBodyShape={onBodyShape}
              heightCm={heightCm}
              onHeightCm={onHeightCm}
              waistIn={waistIn}
              onWaistIn={onWaistIn}
              tryOnTrigger={tryOnTrigger}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
