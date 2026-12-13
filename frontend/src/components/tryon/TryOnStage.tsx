import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import type { TryOnResult } from '../../types';
import { mediaUrl } from '../../lib/config';
import { pillSpring } from '../../lib/motion';
import { cn } from '../../lib/utils';
import type { BodyMetrics } from '../../lib/body';
import BodyFigure from './BodyFigure';
import type { FigureLook } from './avatars';
import type { LayerOutfit } from './GarmentLayers';

export type StageView = 'live' | 'rendered';

interface Props {
  m: BodyMetrics;
  look: FigureLook;
  outfit: LayerOutfit;
  backdrop: string;
  heightLabel: string;
  rendering: boolean;
  rendered: TryOnResult | null;
  view: StageView;
  onView: (v: StageView) => void;
  className?: string;
}

/** The framed figure stage: live layered SVG, scan-beam while rendering, or the server-rendered image. */
export default function TryOnStage({ m, look, outfit, backdrop, heightLabel, rendering, rendered, view, onView, className }: Props) {
  const showRendered = view === 'rendered' && rendered?.image_url;
  return (
    <div className={cn('relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-line shadow-soft', className)} style={{ background: backdrop }}>
      {/* seamless-studio floor glow */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-black/[0.045] to-transparent" aria-hidden="true" />

      <AnimatePresence initial={false}>
        {showRendered ? (
          <motion.img
            key="rendered"
            src={mediaUrl(rendered?.image_url)}
            alt="Rendered look preview"
            initial={{ opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 h-full w-full bg-white object-contain"
          />
        ) : (
          <motion.div key="live" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="absolute inset-x-2 bottom-2 top-5">
            <BodyFigure m={m} look={look} outfit={outfit} heightLabel={heightLabel} title="Live layered outfit preview" />
          </motion.div>
        )}
      </AnimatePresence>

      {rendered?.image_url && (
        <>
          <span className="absolute bottom-3 left-3 z-10">
            {rendered.method === 'gemini' ? (
              <span className="badge-ai bg-white/90 backdrop-blur">
                <Sparkles size={11} strokeWidth={2} /> Gemini AI render
              </span>
            ) : (
              <span className="chip !bg-white/90 !px-2 !py-0.5 !text-[11px] !font-semibold backdrop-blur">Composite preview</span>
            )}
          </span>
          <div className="absolute right-3 top-3 z-10 inline-flex rounded-lg border border-line bg-white/90 p-0.5 backdrop-blur" role="tablist" aria-label="Preview type">
            {(
              [
                ['live', 'Live layers'],
                ['rendered', 'Rendered'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => onView(v)}
                className={cn('relative rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors', view === v ? 'text-ink' : 'text-muted hover:text-ink')}
              >
                {view === v && <motion.span layoutId="tryon-stage-view-pill" transition={pillSpring} className="absolute inset-0 rounded-md bg-ivory ring-1 ring-black/5" />}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <AnimatePresence>
        {rendering && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-20 overflow-hidden bg-white/20 backdrop-blur-[1px]">
            <div className="scan-grid" />
            <div className="scan-beam" />
            <span className="absolute inset-x-0 bottom-4 mx-auto w-fit rounded-full bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-accent-700 shadow-soft ring-1 ring-accent-100">
              <Sparkles size={12} strokeWidth={2} className="mr-1.5 inline animate-pulse-soft" />
              Rendering look preview…
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
