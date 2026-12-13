import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Cpu, Database, KeyRound, Plug, RefreshCw, Server, X } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { backdropVariants } from '../../lib/motion';
import { cn } from '../../lib/utils';

const MCP_COMMAND = 'cd backend && mcp dev wardrobe_mcp_server.py';

const METHOD_STYLE: Record<string, string> = {
  GET: 'bg-sage-50 text-sage-700 ring-sage-100',
  POST: 'bg-accent-50 text-accent-700 ring-accent-100',
  PATCH: 'bg-amber-50 text-amber-700 ring-amber-100',
  DELETE: 'bg-red-50 text-red-600 ring-red-100',
};

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-ivory text-ink-soft">{icon}</span>
        <h3 className="font-serif text-2xl text-ink">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function Flag({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <div className="card-muted flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{label}</p>
        {detail && <p className="truncate text-xs text-muted">{detail}</p>}
      </div>
      <span className={ok ? 'badge-clean' : 'badge-laundry'}>{ok ? 'Configured' : 'Not set'}</span>
    </div>
  );
}

export default function SystemStatusModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { status, refreshStatus, backendOnline } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => closeRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  // keep Tab focus inside the dialog
  const onPanelKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !panelRef.current) return;
    const focusables = panelRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshStatus();
    } finally {
      setRefreshing(false);
    }
  }, [refreshStatus]);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(MCP_COMMAND);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-6">
          <motion.div
            variants={backdropVariants}
            initial="hidden"
            animate="show"
            exit="exit"
            onClick={onClose}
            className="absolute inset-0 bg-ink/30 backdrop-blur-sm"
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="system-status-title"
            onKeyDown={onPanelKey}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 320, damping: 32 } }}
            exit={{ opacity: 0, y: 16, scale: 0.98, transition: { duration: 0.18 } }}
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-lift sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
              <div>
                <p className="eyebrow">System status</p>
                <h2 id="system-status-title" className="heading-serif mt-1 text-3xl sm:text-4xl">
                  Status &amp; MCP Inspector
                </h2>
                <p className="mt-1.5 flex items-center gap-2 text-sm text-muted">
                  <span className={cn('h-2 w-2 rounded-full', backendOnline ? 'bg-sage' : 'bg-amber')} />
                  {backendOnline
                    ? `Backend v${status?.api_version ?? ''} is reachable. Everything runs against your local API.`
                    : 'Backend not reachable. The app is running on its built-in offline engine.'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" onClick={refresh} disabled={refreshing} className="btn-secondary btn-sm" aria-label="Refresh system status">
                  <RefreshCw size={14} strokeWidth={1.75} className={refreshing ? 'animate-spin' : ''} aria-hidden />
                  Refresh
                </button>
                <button ref={closeRef} type="button" onClick={onClose} className="btn-ghost btn-sm !px-2" aria-label="Close system status">
                  <X size={18} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
            </div>

            <div className="scrollbar-thin flex-1 space-y-8 overflow-y-auto px-6 py-6">
              {!status ? (
                <div className="space-y-3">
                  <div className="skeleton h-6 w-1/3" />
                  <div className="skeleton h-40 w-full" />
                  <div className="skeleton h-6 w-1/4" />
                  <div className="skeleton h-32 w-full" />
                </div>
              ) : (
                <>
                  <Section icon={<Server size={15} strokeWidth={1.75} />} title="REST endpoints">
                    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
                      {status.endpoints.map((ep) => (
                        <li key={`${ep.method}${ep.path}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-surface px-4 py-3">
                          <span
                            className={cn(
                              'w-14 shrink-0 rounded-md px-2 py-0.5 text-center font-mono text-[10px] font-bold ring-1 ring-inset',
                              METHOD_STYLE[ep.method] ?? 'bg-ivory text-muted ring-line',
                            )}
                          >
                            {ep.method}
                          </span>
                          <code className="font-mono text-xs font-medium text-ink">{ep.path}</code>
                          <span className="order-last w-full text-xs text-muted sm:order-none sm:w-auto sm:flex-1">{ep.description}</span>
                          <span className="ml-auto flex items-center gap-2 text-xs text-muted">
                            {ep.latency_ms !== null && <span className="tabular-nums">{Math.round(ep.latency_ms)} ms</span>}
                            <span
                              role="img"
                              aria-label={ep.ok ? 'Healthy' : 'Unavailable'}
                              className={cn('h-2.5 w-2.5 rounded-full', ep.ok ? 'bg-sage' : 'bg-red-400')}
                            />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Section>

                  <Section icon={<Plug size={15} strokeWidth={1.75} />} title="MCP server">
                    <div className="card-muted flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <p className="font-mono text-sm font-semibold text-ink">{status.mcp.server}</p>
                        <p className="text-xs text-muted">{status.mcp.transport}</p>
                      </div>
                      <span className={status.mcp.status === 'active' ? 'badge-clean' : 'badge-laundry'}>
                        {status.mcp.status === 'active' ? 'Active' : 'Unavailable'}
                      </span>
                    </div>
                    <div>
                      <p className="eyebrow mb-2">Tools</p>
                      <ul className="space-y-2">
                        {status.mcp.tools.map((tool) => (
                          <li key={tool.name} className="rounded-xl border border-line px-4 py-3">
                            <code className="block break-words font-mono text-xs font-semibold text-accent-700">{tool.signature}</code>
                            <p className="mt-1 text-xs text-muted">{tool.description}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {status.mcp.resources.length > 0 && (
                      <div>
                        <p className="eyebrow mb-2">Resources</p>
                        <ul className="space-y-2">
                          {status.mcp.resources.map((r) => (
                            <li key={r.uri} className="rounded-xl border border-line px-4 py-3">
                              <code className="font-mono text-xs font-semibold text-ink">{r.uri}</code>
                              <p className="mt-1 text-xs text-muted">{r.description}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </Section>

                  <Section icon={<KeyRound size={15} strokeWidth={1.75} />} title="Configuration">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Flag label="Gemini vision & styling" ok={status.gemini_configured} detail={status.model} />
                      <Flag label="OpenWeather" ok={status.weather_configured} detail={status.weather_configured ? 'API key detected' : 'Using keyless Open-Meteo'} />
                    </div>
                    <div className="card-muted flex items-center gap-3 px-4 py-3">
                      <Database size={16} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs text-ink">{status.db.path}</p>
                        <p className="text-xs text-muted">{status.db.items} items stored</p>
                      </div>
                    </div>
                  </Section>

                  <Section icon={<Cpu size={15} strokeWidth={1.75} />} title="Run the MCP server">
                    <p className="text-sm text-muted">
                      Inspect the tools above in the official MCP Inspector, or point any MCP client (Claude Desktop, Cursor) at the same file.
                    </p>
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3.5">
                      <code className="overflow-x-auto whitespace-nowrap font-mono text-xs text-gray-100">
                        <span className="select-none text-gray-500">$ </span>
                        {MCP_COMMAND}
                      </code>
                      <button
                        type="button"
                        onClick={copy}
                        aria-label="Copy command"
                        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                      >
                        {copied ? <Check size={14} strokeWidth={2} aria-hidden /> : <Copy size={14} strokeWidth={1.75} aria-hidden />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </Section>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
