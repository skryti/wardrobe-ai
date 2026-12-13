import { motion } from 'framer-motion';
import { CalendarClock, Home, Layers, ScanLine, ShoppingBag, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { pillSpring } from '../../lib/motion';
import { cn } from '../../lib/utils';
import type { ViewId } from '../../types';
import WeatherPill from './WeatherPill';

const TABS: { id: ViewId; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'upload', label: 'Scan', icon: ScanLine },
  { id: 'wardrobe', label: 'Wardrobe', icon: Layers },
  { id: 'studio', label: 'Studio', icon: Sparkles },
  { id: 'shopping', label: 'Buy Check', icon: ShoppingBag },
  { id: 'planner', label: 'Planner', icon: CalendarClock },
];

export default function Navbar() {
  const { view, setView } = useApp();

  return (
    <header className="glass sticky top-0 z-40 border-x-0 border-t-0 border-b border-line/80">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => setView('home')}
          aria-label="Wardrobe AI, go to home"
          className="flex shrink-0 items-center gap-2 rounded-xl"
        >
          <span className="relative grid h-8 w-8 place-items-center rounded-xl bg-ink text-white shadow-soft">
            <span className="font-serif text-lg leading-none">W</span>
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-white" />
          </span>
          <span className="hidden font-serif text-2xl tracking-tight text-ink sm:block">Wardrobe AI</span>
        </button>

        <nav aria-label="Primary" className="scrollbar-thin min-w-0 overflow-x-auto">
          <ul className="flex items-center gap-0.5 rounded-full border border-line bg-white/70 p-1">
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = view === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => setView(id)}
                    aria-current={active ? 'page' : undefined}
                    aria-label={label}
                    className={cn(
                      'relative flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors md:px-4',
                      active ? 'text-white' : 'text-muted hover:text-ink',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-pill"
                        transition={pillSpring}
                        className="absolute inset-0 rounded-full bg-ink shadow-soft"
                      />
                    )}
                    <Icon size={17} strokeWidth={1.75} className="relative z-10" aria-hidden />
                    <span className="relative z-10 hidden md:inline">{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <WeatherPill />
      </div>
    </header>
  );
}
