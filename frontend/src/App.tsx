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
};

export default function App() {
  const { view } = useApp();
  const [statusOpen, setStatusOpen] = useState(false);
  const closeStatus = useCallback(() => setStatusOpen(false), []);
  const openStatus = useCallback(() => setStatusOpen(true), []);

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
