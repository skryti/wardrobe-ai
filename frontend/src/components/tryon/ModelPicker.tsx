import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Camera, Check, UserRound, X } from 'lucide-react';
import type { StyleGender } from '../../types';
import { pillSpring, staggerContainer, staggerItem } from '../../lib/motion';
import { cn } from '../../lib/utils';
import { REAL_MODELS } from './models';

export interface UploadedModelPhoto {
  file: File;
  url: string;
}

interface Props {
  gender: StyleGender;
  selectedId: string;
  userPhoto: UploadedModelPhoto | null;
  onSelectModel: (id: string) => void;
  onPickPhoto: (file: File) => void;
  onClearPhoto: () => void;
}

export default function ModelPicker({
  gender,
  selectedId,
  userPhoto,
  onSelectModel,
  onPickPhoto,
  onClearPhoto,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const models = REAL_MODELS.filter((m) => m.gender === gender);
  const usingCustom = Boolean(userPhoto && selectedId === 'custom-photo');

  const markBroken = (url: string) => {
    setBrokenUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPickPhoto(f);
          e.target.value = '';
        }}
      />

      <motion.div
        key={`models-${gender}`}
        variants={staggerContainer}
        initial="hidden"
        animate="show"
        className={cn(
          'grid grid-cols-2 gap-2.5',
          models.length === 3 ? 'sm:grid-cols-4' : 'sm:grid-cols-5',
        )}
      >
        {models.map((m) => {
          const active = !usingCustom && selectedId === m.id;
          const broken = Boolean(brokenUrls[m.photoUrl]);
          return (
            <motion.button
              key={m.id}
              variants={staggerItem}
              type="button"
              onClick={() => onSelectModel(m.id)}
              aria-pressed={active}
              aria-label={`${m.name} — ${m.bodyLabel}`}
              className={cn(
                'group relative overflow-hidden rounded-2xl border bg-surface text-left transition-all duration-300',
                active ? 'border-transparent shadow-soft' : 'border-line hover:-translate-y-0.5 hover:shadow-lift',
              )}
            >
              {active && (
                <motion.span
                  layoutId="model-ring-real"
                  transition={pillSpring}
                  className="pointer-events-none absolute inset-0 z-20 rounded-2xl ring-2 ring-accent"
                />
              )}
              <div className="relative aspect-[3/3.8] w-full overflow-hidden bg-ivory">
                {broken ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-ivory to-white text-muted">
                    <UserRound size={24} strokeWidth={1.5} />
                    <span className="text-[11px] font-semibold text-ink">{m.name}</span>
                  </div>
                ) : (
                  <img
                    src={m.photoUrl}
                    alt={`${m.name} (${m.bodyLabel})`}
                    loading="lazy"
                    onError={() => markBroken(m.photoUrl)}
                    className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                )}
                {active && (
                  <span className="absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white shadow">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </div>
              <div className="px-2.5 py-2">
                <p className="truncate text-[12px] font-semibold text-ink">{m.name}</p>
                <p className="truncate text-[10px] font-medium text-accent-700">{m.bodyLabel}</p>
              </div>
            </motion.button>
          );
        })}

        {/* Upload Your Own Photo */}
        <motion.div
          variants={staggerItem}
          className={cn(
            'group relative overflow-hidden rounded-2xl border bg-surface text-left transition-all duration-300',
            usingCustom
              ? 'border-transparent shadow-soft'
              : 'border-dashed border-gray-300 hover:-translate-y-0.5 hover:border-accent-300 hover:shadow-soft',
          )}
        >
          {usingCustom && (
            <motion.span
              layoutId="model-ring-real"
              transition={pillSpring}
              className="pointer-events-none absolute inset-0 z-20 rounded-2xl ring-2 ring-accent"
            />
          )}

          {userPhoto ? (
            <>
              <button
                type="button"
                onClick={() => onSelectModel('custom-photo')}
                aria-pressed={usingCustom}
                className="block w-full text-left"
              >
                <div className="relative aspect-[3/3.8] w-full overflow-hidden bg-ivory">
                  {brokenUrls[userPhoto.url] ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-ivory text-muted">
                      <Camera size={22} strokeWidth={1.5} />
                      <span className="text-[10px] font-medium">Photo ready</span>
                    </div>
                  ) : (
                    <img
                      src={userPhoto.url}
                      alt="Your uploaded photo"
                      onError={() => markBroken(userPhoto.url)}
                      className="h-full w-full object-cover object-top"
                    />
                  )}
                  {usingCustom && (
                    <span className="absolute right-1.5 top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white shadow">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div className="px-2.5 py-2">
                  <p className="truncate text-[12px] font-semibold text-ink">Your Photo</p>
                  <p className="truncate text-[10px] text-muted">Uploaded · Ready</p>
                </div>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearPhoto();
                }}
                aria-label="Clear uploaded photo"
                title="Clear photo"
                className="absolute left-1.5 top-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X size={11} strokeWidth={2.5} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex h-full min-h-[160px] w-full flex-col items-center justify-center gap-2 p-3 text-center"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-50 text-accent transition-transform group-hover:scale-105">
                <Camera size={18} strokeWidth={1.75} />
              </span>
              <div>
                <p className="text-[12px] font-semibold leading-tight text-ink">Upload Your Own Photo</p>
                <p className="mt-0.5 text-[10px] leading-snug text-muted">Full or half-body</p>
              </div>
            </button>
          )}
        </motion.div>
      </motion.div>
    </div>
  );
}
