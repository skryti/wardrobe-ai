import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { motion } from 'framer-motion';
import { ImagePlus, UploadCloud } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useApp } from '../../store/AppContext';

interface DropZoneProps {
  onFile: (file: File) => void;
  disabled?: boolean;
  title?: string;
  hint?: string;
  className?: string;
}

export default function DropZone({
  onFile,
  disabled,
  title = 'Drop a photo here, or click to browse',
  hint = 'JPG, PNG, WEBP or HEIC · one photo at a time',
  className,
}: DropZoneProps) {
  const { toast } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const accept = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('That file is not an image. Please choose a JPG, PNG or WEBP photo.', 'error');
      return;
    }
    onFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    accept(e.dataTransfer.files?.[0]);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <motion.div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label="Upload a photo. Drag and drop or press Enter to choose a file."
      aria-disabled={disabled}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={onKey}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      animate={{ scale: dragging ? 1.015 : 1 }}
      transition={{ type: 'spring', stiffness: 300, damping: 24 }}
      className={cn(
        'group relative cursor-pointer overflow-hidden rounded-3xl bg-surface px-6 py-14 text-center transition-shadow sm:py-20',
        dragging ? 'shadow-glow' : 'shadow-soft hover:shadow-lift',
        disabled && 'pointer-events-none opacity-60',
        className,
      )}
    >
      <div
        className={cn(
          'pointer-events-none absolute inset-0 transition-opacity duration-300',
          dragging ? 'opacity-100' : 'opacity-0',
        )}
        style={{ background: 'radial-gradient(60% 80% at 50% 50%, rgba(79,70,229,0.10), transparent 70%)' }}
      />
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <motion.rect
          x={1}
          y={1}
          rx={26}
          ry={26}
          fill="none"
          strokeWidth={dragging ? 2 : 1.5}
          strokeDasharray="7 7"
          stroke={dragging ? '#4F46E5' : '#D1D5DB'}
          style={{ width: 'calc(100% - 2px)', height: 'calc(100% - 2px)' }}
          initial={{ strokeDashoffset: 0 }}
          animate={{ strokeDashoffset: dragging ? [0, -28] : 0 }}
          transition={dragging ? { duration: 1.1, repeat: Infinity, ease: 'linear' } : { duration: 0.2 }}
        />
      </svg>

      <div className="relative mx-auto flex max-w-md flex-col items-center">
        <motion.div
          animate={{ y: dragging ? -6 : 0 }}
          className={cn(
            'mb-5 flex h-16 w-16 items-center justify-center rounded-2xl transition-colors',
            dragging ? 'bg-accent text-white' : 'bg-accent-50 text-accent',
          )}
        >
          {dragging ? <ImagePlus size={28} strokeWidth={1.75} /> : <UploadCloud size={28} strokeWidth={1.75} />}
        </motion.div>
        <p className="heading-serif text-2xl sm:text-3xl">{dragging ? 'Release to scan' : title}</p>
        <p className="mt-2 text-sm text-muted">{hint}</p>
        <span className="btn-secondary btn-sm mt-6 pointer-events-none">Choose a photo</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Choose an image file"
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </motion.div>
  );
}
