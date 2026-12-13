import { KeyRound, X } from 'lucide-react';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, PresenceContext, motion } from 'framer-motion';
import { pageMotion } from './lib/motion';
import { useApp } from './store/AppContext';
import Footer from './components/layout/Footer';
import Navbar from './components/layout/Navbar';
import StatusBadge from './components/layout/StatusBadge';
import SystemStatusModal from './components/layout/SystemStatusModal';
import Toaster from './components/layout/Toaster';
import HomeView from './views/HomeView';
import PlannerView from './views/PlannerView';
import ShoppingView from './views/ShoppingView';
import StudioView from './views/StudioView';
import UploadView from './views/UploadView';
import WardrobeView from './views/WardrobeView';
import type { ViewId } from './types';

const VIEWS: Record<ViewId, () => JSX.Element> = {
  home: HomeView,
  upload: UploadView,
  wardrobe: WardrobeView,
  studio: StudioView,
  planner: PlannerView,
  shopping: ShoppingView,
};

export default function App() {
  const { view, status } = useApp();
  const [statusOpen, setStatusOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const closeStatus = useCallback(() => setStatusOpen(false), []);
  const openStatus = useCallback(() => setStatusOpen(true), []);
  const missingGeminiKey = Boolean(status?.online && !status.gemini_configured && !bannerDismissed);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [view]);

  const ActiveView = VIEWS[view];

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>
      <Navbar />
      {missingGeminiKey && (
        <div className="border-b border-amber-200 bg-amber-50/90">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 text-xs text-amber-900 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <KeyRound size={14} className="shrink-0 text-amber-700" aria-hidden />
              <span>
                <strong>Gemini API key not configured:</strong> add{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">GEMINI_API_KEY</code> to{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">backend/.env</code> to enable AI
                vision scanning, photorealistic try-on, and Gemini styling advice.
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={openStatus}
                className="font-semibold text-amber-950 underline underline-offset-2 hover:text-amber-700"
              >
                Status
              </button>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Dismiss API key notice"
                className="rounded p-0.5 text-amber-800 hover:bg-amber-100"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
      <main id="main" className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div key={view} {...pageMotion}>
            {/*
              Only this wrapper animates the page exit. Isolating the view's descendants from the
              page-level presence context stops nested motion/layoutId elements (sliding pills etc.)
              from holding the exit open, which would otherwise leave mode="wait" stuck mid-transition.
              Nested <AnimatePresence> blocks inside views create their own context and still work.
            */}
            <PresenceContext.Provider value={null}>
              <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8"><div className="skeleton h-64 w-full" /></div>}>
                <ActiveView />
              </Suspense>
            </PresenceContext.Provider>
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
      <StatusBadge onOpen={openStatus} />
      <SystemStatusModal open={statusOpen} onClose={closeStatus} />
      <Toaster />
    </div>
  );
}
