import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Luggage, ShoppingBag } from 'lucide-react';
import { cn } from '../lib/utils';
import { pageMotion, pillSpring } from '../lib/motion';
import TripPlanner from '../components/planner/TripPlanner';
import ShoppingHelper from '../components/planner/ShoppingHelper';

type Tool = 'trip' | 'shop';

const TOOLS: { id: Tool; label: string; icon: typeof Luggage }[] = [
  { id: 'trip', label: 'Trip & Event Packing', icon: Luggage },
  { id: 'shop', label: 'Should I Buy This?', icon: ShoppingBag },
];

export default function PlannerView() {
  const [tool, setTool] = useState<Tool>('trip');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-8 sm:mb-10">
        <p className="eyebrow mb-3">Planner</p>
        <h1 className="heading-serif text-4xl sm:text-5xl lg:text-6xl">Smart Planner &amp; Shopping Helper</h1>
        <p className="mt-3 max-w-2xl text-base text-muted sm:text-lg">
          Pack a capsule that works for every day of your trip, or check a potential purchase against what you already own.
        </p>
        <div role="tablist" aria-label="Planner tools" className="mt-7 inline-flex rounded-2xl border border-line bg-ivory p-1">
          {TOOLS.map((t) => {
            const active = tool === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTool(t.id)}
                className={cn('relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:px-5', active ? 'text-ink' : 'text-muted hover:text-ink')}
              >
                {active && (
                  <motion.span layoutId="planner-tool-pill" transition={pillSpring} className="absolute inset-0 rounded-xl border border-line bg-surface shadow-soft" />
                )}
                <span className="relative flex items-center gap-2">
                  <Icon size={16} strokeWidth={1.75} />
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <AnimatePresence mode="wait">
        <motion.div key={tool} {...pageMotion}>
          {tool === 'trip' ? <TripPlanner /> : <ShoppingHelper />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
