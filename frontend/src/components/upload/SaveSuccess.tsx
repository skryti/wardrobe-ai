import { motion, type Variants } from 'framer-motion';
import { ScanLine, Shirt } from 'lucide-react';

interface SaveSuccessProps {
  count: number;
  onViewWardrobe: () => void;
  onScanAnother: () => void;
}

// Stroke-draw animation: the SVG `pathLength={1}` attribute normalises each path's length to 1,
// so animating strokeDashoffset 1 → 0 with strokeDasharray 1 draws the stroke from start to end.
const circleDraw: Variants = {
  hidden: { strokeDashoffset: 1 },
  show: { strokeDashoffset: 0, transition: { duration: 0.6, ease: 'easeInOut' } },
};
const checkDraw: Variants = {
  hidden: { strokeDashoffset: 1 },
  show: { strokeDashoffset: 0, transition: { duration: 0.45, delay: 0.5, ease: 'easeOut' } },
};

const DOTS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2;
  const dist = 78 + (i % 3) * 16;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, size: 5 + (i % 3) * 2, amber: i % 4 === 0 };
});

export default function SaveSuccess({ count, onViewWardrobe, onScanAnother }: SaveSuccessProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="card mx-auto flex max-w-xl flex-col items-center px-6 py-14 text-center sm:py-16"
      role="status"
    >
      <div className="relative flex h-32 w-32 items-center justify-center">
        {[0, 0.25].map((d) => (
          <motion.span
            key={d}
            className="absolute inset-4 rounded-full border-2 border-sage"
            initial={{ scale: 0.8, opacity: 0.7 }}
            animate={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 1.1, delay: 0.35 + d, ease: 'easeOut' }}
          />
        ))}
        {DOTS.map((d, i) => (
          <motion.span
            key={i}
            className={d.amber ? 'absolute rounded-full bg-amber' : 'absolute rounded-full bg-sage'}
            style={{ width: d.size, height: d.size }}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
            animate={{ x: d.x, y: d.y, opacity: [0, 1, 0], scale: [0, 1, 0.6] }}
            transition={{ duration: 1.1, delay: 0.45, ease: 'easeOut' }}
          />
        ))}
        <motion.svg
          viewBox="0 0 100 100"
          className="relative h-28 w-28"
          initial={{ scale: 0.6 }}
          animate={{ scale: [0.6, 1.12, 1] }}
          transition={{ duration: 0.7, times: [0, 0.7, 1], ease: 'easeOut' }}
          aria-hidden="true"
        >
          <motion.circle
            cx={50}
            cy={50}
            r={42}
            fill="#ECFDF5"
            stroke="#10B981"
            strokeWidth={4}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            style={{ strokeDashoffset: 1 }}
            variants={circleDraw}
            initial="hidden"
            animate="show"
          />
          <motion.path
            d="M31 52 L45 66 L70 36"
            fill="none"
            stroke="#059669"
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1"
            style={{ strokeDashoffset: 1 }}
            variants={checkDraw}
            initial="hidden"
            animate="show"
          />
        </motion.svg>
      </div>

      <motion.h2
        className="heading-serif mt-6 text-3xl sm:text-4xl"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7 }}
      >
        Saved {count} {count === 1 ? 'piece' : 'pieces'} to your wardrobe
      </motion.h2>
      <motion.p
        className="mt-2 max-w-sm text-sm text-muted"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.85 }}
      >
        They are marked Clean and ready for outfit suggestions, packing plans and the try-on studio.
      </motion.p>
      <motion.div
        className="mt-8 flex flex-wrap justify-center gap-3"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1 }}
      >
        <button type="button" className="btn-primary" onClick={onViewWardrobe}>
          <Shirt size={16} strokeWidth={1.75} /> View Wardrobe
        </button>
        <button type="button" className="btn-secondary" onClick={onScanAnother}>
          <ScanLine size={16} strokeWidth={1.75} /> Scan another
        </button>
      </motion.div>
    </motion.div>
  );
}
