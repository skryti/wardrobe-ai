import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import type { WardrobeItem } from '../../types';
import { pillSpring, staggerContainer, staggerItem } from '../../lib/motion';
import { cn } from '../../lib/utils';
import { metricsFor } from '../../lib/body';
import BodyFigure from './BodyFigure';
import type { FigureLook } from './avatars';
import { AVATARS, STUDIO_MODELS } from './avatars';
import type { LayerOutfit } from './GarmentLayers';

function portraitTee(color: string): WardrobeItem {
  return {
    id: 'portrait-tee',
    name: 'Portrait tee',
    category: 'Tops',
    type: 'T-Shirt',
    color: 'Neutral',
    color_hex: color,
    season: 'All-Season',
    occasion: 'College / Everyday',
    formality: 'Casual',
    warmth: 1,
    status: 'Clean',
    wear_count: 0,
    image_url: '',
    last_worn: null,
    created_at: '',
  };
}

interface CardProps {
  name: string;
  descriptor: string;
  look: FigureLook;
  body: Parameters<typeof metricsFor>[0];
  backdrop: string;
  tee: string;
  active: boolean;
  ringId: string;
  onSelect: () => void;
}

/** Head-and-shoulders portrait card — cropped from the same figure geometry used for the full-body preview. */
function PortraitCard({ name, descriptor, look, body, backdrop, tee, active, ringId, onSelect }: CardProps) {
  const m = useMemo(() => metricsFor(body), [body]);
  const outfit = useMemo<LayerOutfit>(() => ({ top: portraitTee(tee), outerwear: null, bottom: null, footwear: null, accessories: [] }), [tee]);
  const vb = `${m.cx - 74} ${m.top - 12} 148 190`;
  return (
    <motion.button
      variants={staggerItem}
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={`${name} — ${descriptor}`}
      className={cn(
        'group relative overflow-hidden rounded-2xl border bg-surface text-left transition-all duration-300',
        active ? 'border-transparent shadow-soft' : 'border-line hover:-translate-y-1 hover:shadow-lift',
      )}
    >
      {active && (
        <motion.span layoutId={ringId} transition={pillSpring} className="pointer-events-none absolute inset-0 z-20 rounded-2xl ring-2 ring-accent" />
      )}
      <div className="relative aspect-[4/4.6] w-full overflow-hidden" style={{ background: backdrop }}>
        <BodyFigure m={m} look={look} outfit={outfit} viewBox={vb} floor={false} className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.03]" title={name} />
        {active && (
          <span className="absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white shadow">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
      </div>
      <div className="px-3 py-2.5">
        <p className="text-[13px] font-semibold text-ink">{name}</p>
        <p className="truncate text-[11px] text-muted">{descriptor}</p>
      </div>
    </motion.button>
  );
}

interface Props {
  kind: 'avatar' | 'studio';
  value: string;
  onChange: (id: string) => void;
}

export default function ModelPicker({ kind, value, onChange }: Props) {
  if (kind === 'avatar') {
    return (
      <motion.div variants={staggerContainer} initial="hidden" animate="show" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {AVATARS.map((a) => (
          <PortraitCard
            key={a.id}
            name={a.name}
            descriptor={a.descriptor}
            look={a.look}
            body={a.body}
            backdrop={`linear-gradient(180deg, ${a.backdrop[0]}, ${a.backdrop[1]})`}
            tee="#E9E7E1"
            active={value === a.id}
            ringId="model-ring-avatar"
            onSelect={() => onChange(a.id)}
          />
        ))}
      </motion.div>
    );
  }
  return (
    <motion.div variants={staggerContainer} initial="hidden" animate="show" className="grid grid-cols-3 gap-3">
      {STUDIO_MODELS.map((s) => (
        <PortraitCard
          key={s.id}
          name={s.name}
          descriptor={s.descriptor}
          look={s.look}
          body={s.body}
          backdrop="linear-gradient(180deg,#F7F6F3,#ECEAE5)"
          tee="#F2F0EB"
          active={value === s.id}
          ringId="model-ring-studio"
          onSelect={() => onChange(s.id)}
        />
      ))}
    </motion.div>
  );
}
