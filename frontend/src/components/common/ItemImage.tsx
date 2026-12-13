import { useLayoutEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { Category } from '../../types';
import { mediaUrl } from '../../lib/config';
import { cn, needsBorder } from '../../lib/utils';

interface ItemImageProps {
  src: string | null | undefined;
  alt: string;
  category: Category;
  type: string;
  colorHex: string;
  className?: string;
  imgClassName?: string;
  /** object-contain instead of object-cover (useful for flat-lay boards). */
  contain?: boolean;
}

/**
 * Real product photograph container with shimmer loading and a clean editorial fallback
 * (zero cartoon/SVG garment illustrations).
 */
export default function ItemImage({ src, alt, category, type, colorHex, className, imgClassName, contain }: ItemImageProps) {
  const resolved = mediaUrl(src);
  const imgRef = useRef<HTMLImageElement>(null);
  // Load state is keyed by URL (not reset in an effect) so cached images that fire `load`
  // synchronously on mount are never flipped back to "loading".
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = !resolved || failedSrc === resolved;
  const loaded = loadedSrc === resolved;

  useLayoutEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) setLoadedSrc(resolved);
  }, [resolved]);

  return (
    <div className={cn('relative overflow-hidden bg-ivory', className)}>
      {!failed && (
        <img
          ref={imgRef}
          src={resolved}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoadedSrc(resolved)}
          onError={() => setFailedSrc(resolved)}
          className={cn(
            'h-full w-full transition-opacity duration-500',
            contain ? 'object-contain' : 'object-cover',
            loaded ? 'opacity-100' : 'opacity-0',
            imgClassName,
          )}
        />
      )}
      {!failed && !loaded && <div className="skeleton absolute inset-0 rounded-none" />}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-ivory to-white p-2 text-center">
          <span
            className={cn('h-5 w-5 rounded-full shadow-inner', needsBorder(colorHex) && 'ring-1 ring-gray-300')}
            style={{ backgroundColor: colorHex }}
          />
          <ImageOff size={14} strokeWidth={1.6} className="text-muted-light" />
          <span className="max-w-full truncate text-[10px] font-medium text-muted">
            {type || category}
          </span>
        </div>
      )}
    </div>
  );
}
