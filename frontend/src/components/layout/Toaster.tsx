import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useToasts } from '../../store/AppContext';
import { cn } from '../../lib/utils';
import type { ToastKind } from '../../types';

const STYLE: Record<ToastKind, { ring: string; icon: string; Icon: typeof Info }> = {
  success: { ring: 'border-l-sage', icon: 'text-sage-600', Icon: CheckCircle2 },
  info: { ring: 'border-l-accent', icon: 'text-accent', Icon: Info },
  error: { ring: 'border-l-red-500', icon: 'text-red-500', Icon: AlertCircle },
};

export default function Toaster() {
  const { toasts, dismissToast } = useToasts();
  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-16 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-5 sm:left-5 sm:items-start"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const { ring, icon, Icon } = STYLE[t.kind];
          return (
            <motion.div
              key={t.id}
              layout
              role={t.kind === 'error' ? 'alert' : 'status'}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: -16, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-line border-l-4 bg-surface py-3 pl-3.5 pr-2.5 shadow-lift',
                ring,
              )}
            >
              <Icon size={18} strokeWidth={1.75} className={cn('mt-0.5 shrink-0', icon)} aria-hidden />
              <p className="flex-1 text-sm text-ink">{t.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-1 text-muted-light transition hover:bg-ivory hover:text-ink"
              >
                <X size={14} strokeWidth={1.75} aria-hidden />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
