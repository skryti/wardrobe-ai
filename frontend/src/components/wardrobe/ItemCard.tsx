import { motion } from 'framer-motion';
import { Waves } from 'lucide-react';
import type { WardrobeItem } from '../../types';
import { staggerItem } from '../../lib/motion';
import { cn, needsBorder } from '../../lib/utils';
import ItemImage from '../common/ItemImage';
import StatusSwitch from './StatusSwitch';

interface Props {
  item: WardrobeItem;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
}

export default function ItemCard({ item, onOpen, onToggle }: Props) {
  const laundry = item.status === 'In Laundry';
  return (
    <motion.div
      layout
      variants={staggerItem}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
      transition={{ layout: { type: 'spring', stiffness: 380, damping: 34 } }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={`Open details for ${item.name}`}
        onClick={() => onOpen(item.id)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpen(item.id);
          }
        }}
        className="card card-hover cursor-pointer overflow-hidden text-left"
      >
        <div className="relative">
          <ItemImage
            src={item.image_url}
            alt={item.name}
            category={item.category}
            type={item.type}
            colorHex={item.color_hex}
            className={cn('aspect-[4/5] w-full transition-opacity duration-300', laundry && 'opacity-60')}
          />
          {laundry && (
            <span className="badge-laundry absolute left-2.5 top-2.5 bg-amber-50/95 backdrop-blur">
              <Waves size={12} strokeWidth={1.75} />
              In Laundry
            </span>
          )}
        </div>
        <div className={cn('space-y-2.5 p-3.5 transition-opacity duration-300', laundry && 'opacity-80')}>
          <div>
            <h3 className="truncate text-sm font-semibold text-ink">{item.name}</h3>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <span
                className={cn('h-3 w-3 shrink-0 rounded-full', needsBorder(item.color_hex) && 'border border-line')}
                style={{ backgroundColor: item.color_hex }}
              />
              <span className="truncate">{item.color}</span>
              <span className="ml-auto shrink-0">Worn {item.wear_count}x</span>
            </p>
          </div>
          <span className="chip !px-2 !py-0.5 !text-[11px]">{item.occasion}</span>
          <div className="flex items-center border-t border-line pt-2.5">
            <StatusSwitch status={item.status} name={item.name} onToggle={() => onToggle(item.id)} />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
