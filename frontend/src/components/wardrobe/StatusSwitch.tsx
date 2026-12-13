import { motion } from 'framer-motion';
import type { ItemStatus } from '../../types';
import { cn } from '../../lib/utils';

interface Props {
  status: ItemStatus;
  onToggle: () => void;
  name: string;
  showLabel?: boolean;
}

/** One-tap Clean / In Laundry switch. Clicks never bubble to the parent card. */
export default function StatusSwitch({ status, onToggle, name, showLabel = true }: Props) {
  const clean = status === 'Clean';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={clean}
      aria-label={`${name}: ${clean ? 'clean' : 'in laundry'}. Toggle status`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="group inline-flex items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300 focus-visible:ring-offset-2"
    >
      <span
        className={cn(
          'flex h-5 w-9 items-center rounded-full p-0.5 transition-colors duration-300',
          clean ? 'justify-start bg-sage' : 'justify-end bg-amber',
        )}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
          className="h-4 w-4 rounded-full bg-white shadow"
        />
      </span>
      {showLabel && (
        <span className={cn('text-xs font-semibold', clean ? 'text-sage-700' : 'text-amber-700')}>
          {clean ? 'Clean' : 'In Laundry'}
        </span>
      )}
    </button>
  );
}
