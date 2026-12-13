import { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, ImagePlus, Lock, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useApp } from '../../store/AppContext';

export interface PersonalPhoto {
  file: File;
  url: string;
}

interface Props {
  enabled: boolean;
  onToggle: (v: boolean) => void;
  photo: PersonalPhoto | null;
  onPick: (file: File) => void;
  onClear: () => void;
}

const MAX_BYTES = 8 * 1024 * 1024;

/** Opt-in personal photo mode. The photo never leaves the browser until the user presses "Render Look Preview". */
export default function PhotoModeDrawer({ enabled, onToggle, photo, onPick, onClear }: Props) {
  const { toast } = useApp();
  const input = useRef<HTMLInputElement>(null);

  const handle = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please choose an image file (JPG, PNG or WebP).', 'error');
      return;
    }
    if (file.size > MAX_BYTES) {
      toast('That photo is larger than 8 MB — try a smaller one.', 'error');
      return;
    }
    onPick(file);
  };

  return (
    <div className="rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ivory text-ink-soft ring-1 ring-line">
            <Camera size={17} strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Personal photo &amp; face mode</p>
            <p className="truncate text-xs text-muted">Use your own reference photo instead of an avatar</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Enable personal photo mode"
          onClick={() => onToggle(!enabled)}
          className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', enabled ? 'bg-accent' : 'bg-gray-300')}
        >
          <motion.span
            layout
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', enabled ? 'right-0.5' : 'left-0.5')}
          />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {enabled && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="border-t border-line px-4 pb-4 pt-3.5">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-100">
                <Lock size={11} strokeWidth={2} /> Optional · stays on your device until you render
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Your photo is shown only in this browser tab. It is sent to the AI renderer solely when you press
                &ldquo;Render Look Preview&rdquo;, and you can remove it at any time.
              </p>

              <input
                ref={input}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Upload a reference photo"
                onChange={(e) => {
                  handle(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              {!photo ? (
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handle(e.dataTransfer.files?.[0]);
                  }}
                  className="mt-3 flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-ivory/60 px-4 py-6 text-sm text-muted transition-colors hover:border-accent-300 hover:bg-accent-50/50 hover:text-accent-700"
                >
                  <ImagePlus size={22} strokeWidth={1.5} />
                  <span className="font-semibold">Upload a reference photo</span>
                  <span className="text-xs">Drop an image here or click to browse · full-body works best</span>
                </button>
              ) : (
                <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-ivory/60 p-2.5">
                  <img src={photo.url} alt="Your reference photo preview" className="h-16 w-12 rounded-lg object-cover ring-1 ring-line" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{photo.file.name}</p>
                    <p className="text-xs text-muted">{(photo.file.size / 1024).toFixed(0)} KB · local preview only</p>
                  </div>
                  <button type="button" onClick={() => input.current?.click()} className="btn-secondary btn-sm">
                    Replace
                  </button>
                  <button type="button" onClick={onClear} className="btn-sm btn rounded-lg border border-red-100 bg-red-50 text-red-600 hover:bg-red-100" aria-label="Clear Photo">
                    <Trash2 size={13} strokeWidth={1.75} /> Clear Photo
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
