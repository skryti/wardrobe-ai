import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, UserRound } from 'lucide-react';
import type { Fit, TryOnResult, WardrobeItem } from '../../types';
import { FIT_LABELS } from '../../types';
import { mediaUrl } from '../../lib/config';
import { pillSpring } from '../../lib/motion';
import { cn, needsBorder } from '../../lib/utils';
import ItemImage from '../common/ItemImage';

export type StageView = 'lookbook' | 'rendered';

interface Props {
  modelPhotoUrl: string;
  modelLabel: string;
  items: WardrobeItem[];
  activeFit: Fit;
  rendering: boolean;
  rendered: TryOnResult | null;
  view: StageView;
  onView: (v: StageView) => void;
  className?: string;
}

/**
 * Clean Try-On Preview Frame:
 * - Shows the clean rendered studio photograph (without debug overlays or watermarks on the image).
 * - Before rendering, shows the selected model photograph alongside thumbnails of chosen pieces.
 * - Includes onError handlers so no broken image icon ever appears.
 */
export default function TryOnStage({
  modelPhotoUrl,
  modelLabel,
  items,
  activeFit,
  rendering,
  rendered,
  view,
  onView,
  className,
}: Props) {
  const [brokenModelUrl, setBrokenModelUrl] = useState<string | null>(null);
  const [brokenRenderedUrl, setBrokenRenderedUrl] = useState<string | null>(null);

  const resolvedRendered = rendered?.image_url ? mediaUrl(rendered.image_url) : '';
  useEffect(() => {
    setBrokenRenderedUrl(null);
  }, [resolvedRendered]);
  const showRendered = view === 'rendered' && Boolean(resolvedRendered) && brokenRenderedUrl !== resolvedRendered;
  const modelBroken = !modelPhotoUrl || brokenModelUrl === modelPhotoUrl;

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-line bg-[#F6F5F2] shadow-soft',
        showRendered ? 'bg-[#EAEBE9]' : 'min-h-[420px]',
        className,
      )}
    >
      <AnimatePresence mode="wait">
        {showRendered ? (
          <motion.div
            key={resolvedRendered}
            initial={{ opacity: 0, scale: 1.01 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="relative flex aspect-[9/16] max-h-[680px] w-full items-center justify-center bg-[#EAEBE9]"
          >
            <img
              src={resolvedRendered}
              alt="Virtual try-on studio look"
              onError={() => setBrokenRenderedUrl(resolvedRendered)}
              className="h-full w-full object-contain"
            />
          </motion.div>
        ) : (
          <motion.div
            key="lookbook"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="grid h-full grid-cols-1 gap-3 p-3 sm:grid-cols-[1.08fr_1fr]"
          >
            {/* Selected model photograph */}
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-line bg-surface">
              {modelBroken ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-ivory text-muted">
                  <UserRound size={32} strokeWidth={1.5} />
                  <span className="text-xs font-medium text-ink">{modelLabel}</span>
                </div>
              ) : (
                <img
                  src={modelPhotoUrl}
                  alt={modelLabel}
                  onError={() => setBrokenModelUrl(modelPhotoUrl)}
                  className="h-full w-full object-cover object-top"
                />
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent p-3 pt-10">
                <span className="inline-flex items-center rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-ink shadow-sm backdrop-blur">
                  {modelLabel}
                </span>
              </div>
            </div>

            {/* Selected wardrobe pieces grid */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-line bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Selected Pieces</p>
                <span className="chip !px-2 !py-0.5 !text-[10px] !font-semibold">{FIT_LABELS[activeFit] ?? 'Regular'}</span>
              </div>

              {items.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line bg-ivory/40 px-4 py-8 text-center">
                  <p className="text-xs font-medium text-ink">No items picked yet</p>
                  <p className="mt-1 text-[11px] text-muted">Click clothes on the left to add them to your look.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {items.slice(0, 6).map((it) => (
                    <div key={it.id} className="overflow-hidden rounded-lg border border-line bg-ivory/40">
                      <ItemImage
                        src={it.image_url}
                        alt={it.name}
                        category={it.category}
                        type={it.type}
                        colorHex={it.color_hex}
                        contain
                        className="aspect-square w-full bg-white p-1"
                      />
                      <div className="border-t border-line bg-white px-2 py-1">
                        <p className="truncate text-[10px] font-semibold text-ink">{it.name}</p>
                        <p className="flex items-center gap-1 truncate text-[9px] text-muted">
                          <span
                            className={cn('h-1.5 w-1.5 shrink-0 rounded-full', needsBorder(it.color_hex) && 'ring-1 ring-gray-300')}
                            style={{ backgroundColor: it.color_hex }}
                          />
                          {it.color}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {rendered?.message && !rendered.image_url && (
                <p className="rounded-lg bg-ivory px-2.5 py-2 text-[10px] leading-snug text-muted">
                  {rendered.message}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {resolvedRendered && brokenRenderedUrl !== resolvedRendered && (
        <div
          className="absolute right-3 top-3 z-10 inline-flex rounded-lg border border-line bg-white/92 p-0.5 shadow-sm backdrop-blur"
          role="tablist"
          aria-label="Preview view"
        >
          {(
            [
              ['rendered', 'Final Look'],
              ['lookbook', 'Model + Pieces'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => onView(v)}
              className={cn(
                'relative rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors',
                view === v ? 'text-ink' : 'text-muted hover:text-ink',
              )}
            >
              {view === v && (
                <motion.span
                  layoutId="tryon-stage-view-pill"
                  transition={pillSpring}
                  className="absolute inset-0 rounded-md bg-ivory ring-1 ring-black/5"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>
      )}

      <AnimatePresence>
        {rendering && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-20 overflow-hidden bg-white/40 backdrop-blur-[2px]"
          >
            <div className="scan-grid" />
            <div className="scan-beam" />
            <span className="absolute inset-x-0 bottom-4 mx-auto w-fit rounded-full bg-white/95 px-4 py-2 text-xs font-semibold text-accent-700 shadow-lift ring-1 ring-accent-100">
              <Sparkles size={13} strokeWidth={2} className="mr-1.5 inline animate-pulse-soft" />
              Creating your studio look…
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
