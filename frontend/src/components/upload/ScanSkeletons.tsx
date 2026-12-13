import { motion } from 'framer-motion';

export default function ScanSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: [0.55, 1, 0.55], y: 0 }}
          transition={{ opacity: { duration: 1.8, repeat: Infinity, delay: i * 0.25 }, y: { duration: 0.35, delay: i * 0.1 } }}
          className="card flex gap-4 p-4"
        >
          <div className="skeleton h-24 w-24 shrink-0" />
          <div className="flex-1 space-y-3">
            <div className="skeleton h-9 w-2/3" />
            <div className="grid grid-cols-3 gap-2">
              <div className="skeleton h-8" />
              <div className="skeleton h-8" />
              <div className="skeleton h-8" />
            </div>
            <div className="skeleton h-2 w-1/2" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}
