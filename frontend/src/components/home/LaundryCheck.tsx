import { AnimatePresence, motion } from 'framer-motion';
import { Check, Waves } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import ItemImage from '../common/ItemImage';

export default function LaundryCheck() {
  const { items, toggleStatus } = useApp();
  const laundry = items.filter((i) => i.status === 'In Laundry');

  return (
    <div className="card p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Waves size={18} strokeWidth={1.75} className="text-amber-600" />
        <h3 className="heading-serif text-2xl">Laundry check</h3>
      </div>
      {laundry.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Nothing in the wash. Every piece is ready to wear.</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          <AnimatePresence initial={false}>
            {laundry.slice(0, 5).map((item) => (
              <motion.li
                key={item.id}
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="flex items-center gap-3">
                  <ItemImage
                    src={item.image_url}
                    alt={item.name}
                    category={item.category}
                    type={item.type}
                    colorHex={item.color_hex}
                    className="h-11 w-11 shrink-0 rounded-lg"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{item.name}</span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => void toggleStatus(item.id)}
                    aria-label={`Mark ${item.name} clean`}
                  >
                    <Check size={14} strokeWidth={1.75} className="text-sage-600" />
                    Mark clean
                  </button>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
          {laundry.length > 5 && <li className="text-xs text-muted">+{laundry.length - 5} more in the wardrobe</li>}
        </ul>
      )}
    </div>
  );
}
