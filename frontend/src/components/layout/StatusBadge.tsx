import { cn } from '../../lib/utils';
import { useApp } from '../../store/AppContext';

export default function StatusBadge({ onOpen }: { onOpen: () => void }) {
  const { backendOnline } = useApp();
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${backendOnline ? 'API and MCP connected' : 'Offline demo mode'}. Open system status`}
      className="glass fixed bottom-4 right-4 z-40 flex items-center gap-2.5 rounded-full px-3.5 py-2 text-xs font-semibold text-ink-soft shadow-lift transition hover:-translate-y-0.5 hover:bg-white/90"
    >
      <span className="relative flex h-2.5 w-2.5">
        {backendOnline && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sage opacity-60" />}
        <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', backendOnline ? 'bg-sage' : 'bg-amber')} />
      </span>
      <span className="whitespace-nowrap">{backendOnline ? 'API & MCP Connected' : 'Offline Demo Mode'}</span>
    </button>
  );
}
