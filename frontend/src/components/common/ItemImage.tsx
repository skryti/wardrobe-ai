import { useLayoutEffect, useRef, useState } from 'react';
import type { Category } from '../../types';
import { mediaUrl } from '../../lib/config';
import { cn, needsBorder, shade } from '../../lib/utils';

interface GarmentGlyphProps {
  category: Category;
  type: string;
  color: string; // hex
  className?: string;
}

/** Clean line-art garment illustration, tinted with the item color. Used as an image fallback. */
export function GarmentGlyph({ category, type, color, className }: GarmentGlyphProps) {
  const stroke = needsBorder(color) ? '#9CA3AF' : shade(color, -0.35);
  const fill = color;
  const t = type.toLowerCase();
  const common = { fill, stroke, strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

  let shape: JSX.Element;
  if (category === 'Bottoms') {
    shape = t.includes('short') ? (
      <path {...common} d="M30 28h40l4 34H54l-4-16-4 16H26z" />
    ) : t.includes('skirt') ? (
      <path {...common} d="M34 26h32l10 50H24z" />
    ) : (
      <g>
        <path {...common} d="M32 18h36l4 66H56l-6-44-6 44H28z" />
        <path d="M32 24h36" stroke={stroke} strokeWidth={1.2} fill="none" />
      </g>
    );
  } else if (category === 'Footwear') {
    shape = t.includes('boot') ? (
      <path {...common} d="M30 26h18v26c8 2 18 6 24 12 3 3 2 8-3 8H28c-2 0-3-1-3-3z" />
    ) : t.includes('heel') ? (
      <path {...common} d="M24 66c10-2 20-12 28-22 6 4 14 10 22 14 3 2 2 8-2 8H54l-2-6-8 6H28c-4 0-6-2-4 0z" />
    ) : (
      <g>
        <path {...common} d="M20 58c0-6 4-10 10-12l14-6c4 6 12 8 20 8 8 0 14 4 16 10v4c0 3-2 5-5 5H25c-3 0-5-2-5-5z" />
        <path d="M22 64h56" stroke={stroke} strokeWidth={1.2} fill="none" />
      </g>
    );
  } else if (category === 'Accessories') {
    if (t.includes('sun') || t.includes('glass')) {
      shape = (
        <g {...common}>
          <rect x="18" y="40" width="26" height="18" rx="8" />
          <rect x="56" y="40" width="26" height="18" rx="8" />
          <path d="M44 46c4-3 8-3 12 0" fill="none" />
        </g>
      );
    } else if (t.includes('watch')) {
      shape = (
        <g {...common}>
          <rect x="40" y="16" width="20" height="68" rx="6" />
          <circle cx="50" cy="50" r="15" />
          <path d="M50 42v8l5 4" fill="none" />
        </g>
      );
    } else if (t.includes('belt')) {
      shape = (
        <g {...common}>
          <rect x="12" y="44" width="76" height="12" rx="3" />
          <rect x="38" y="40" width="16" height="20" rx="2" fill="none" />
        </g>
      );
    } else if (t.includes('cap')) {
      shape = <path {...common} d="M24 56c0-16 12-26 26-26s26 10 26 26zM50 56h32c2 0 2 6-2 6H50z" />;
    } else {
      shape = (
        <g {...common}>
          <rect x="24" y="34" width="52" height="46" rx="8" />
          <path d="M38 34v-6a12 12 0 0 1 24 0v6" fill="none" />
        </g>
      );
    }
  } else {
    // Tops
    const longSleeve = /hoodie|jacket|sweat|sweater|blazer|overshirt|shirt|kurta/.test(t) && !/t-shirt|tee/.test(t);
    shape = (
      <g>
        <path
          {...common}
          d={
            longSleeve
              ? 'M38 16l-18 8-8 46 10 2 6-30v42h44V42l6 30 10-2-8-46-18-8c-2 5-6 8-12 8s-10-3-12-8z'
              : 'M38 18l-22 10 6 14 8-4v42h40V38l8 4 6-14-22-10c-2 5-6 8-12 8s-10-3-12-8z'
          }
        />
        {/shirt|kurta|blazer|jacket|overshirt/.test(t) && !/t-shirt/.test(t) && (
          <path d="M50 26v54" stroke={stroke} strokeWidth={1.2} fill="none" />
        )}
        {/hoodie/.test(t) && <path d="M40 18c2 8 18 8 20 0" stroke={stroke} strokeWidth={1.2} fill="none" />}
      </g>
    );
  }

  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      {shape}
    </svg>
  );
}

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
 * Product thumbnail with graceful fallback: shows a tinted garment illustration
 * when the image is missing or fails to load, and a shimmer while loading.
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
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-ivory to-white">
          <GarmentGlyph category={category} type={type} color={colorHex} className="h-3/5 w-3/5 drop-shadow-sm" />
        </div>
      )}
    </div>
  );
}
