import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ScanLine, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import ItemImage from '../common/ItemImage';
import type { Category, WardrobeItem } from '../../types';

const ROTATIONS = ['-rotate-3', 'rotate-2', 'rotate-3', '-rotate-2'];
const OFFSETS = ['mt-0', 'mt-10', '-mt-4', 'mt-6'];

export default function Hero() {
  const { items, setView } = useApp();

  const collage = useMemo<WardrobeItem[]>(() => {
    const order: Category[] = ['Tops', 'Bottoms', 'Footwear', 'Accessories'];
    const picks: WardrobeItem[] = [];
    for (const c of order) {
      const found = items.find((i) => i.category === c && i.image_url);
      if (found) picks.push(found);
    }
    return picks;
  }, [items]);

  return (
    <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-6">
      <div>
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="eyebrow flex items-center gap-2"
        >
          <Sparkles size={14} strokeWidth={1.75} className="text-accent" />
          Studio Overview
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05 }}
          className="heading-serif mt-4 text-5xl leading-[1.04] sm:text-6xl lg:text-7xl"
        >
          Your Closet, <span className="italic text-accent">Digitized</span> &amp; Styled by AI
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.15 }}
          className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg"
        >
          Scan what you own, keep track of what is clean, and get a considered outfit for today in one click.
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.25 }}
          className="mt-8 flex flex-wrap items-center gap-3"
        >
          <button type="button" className="btn-primary" onClick={() => setView('studio')}>
            <Sparkles size={16} strokeWidth={1.75} />
            Generate today&rsquo;s look
            <ArrowRight size={16} strokeWidth={1.75} />
          </button>
          <button type="button" className="btn-secondary" onClick={() => setView('upload')}>
            <ScanLine size={16} strokeWidth={1.75} />
            Scan a piece
          </button>
        </motion.div>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="mt-8 inline-flex items-center gap-2 rounded-full border border-sage-100 bg-sage-50 px-3.5 py-2 text-xs font-medium text-sage-700"
        >
          <ShieldCheck size={16} strokeWidth={1.75} />
          Privacy-First: Your photos stay local or use built-in avatars
        </motion.div>
      </div>

      <div className="relative mx-auto grid w-full max-w-md grid-cols-2 gap-4 sm:gap-5" aria-hidden="true">
        <div className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-accent-50 via-white to-amber-50 opacity-80 blur-2xl" />
        {collage.map((item, i) => (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.2 + i * 0.1, duration: 0.5 }}
            className={OFFSETS[i % OFFSETS.length]}
          >
            <div
              className={`${ROTATIONS[i % ROTATIONS.length]} animate-float rounded-2xl border border-line bg-white p-1.5 shadow-lift`}
              style={{ animationDelay: `${i * 0.6}s` }}
            >
              <ItemImage
                src={item.image_url}
                alt=""
                category={item.category}
                type={item.type}
                colorHex={item.color_hex}
                className="aspect-[4/5] w-full rounded-xl"
              />
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
