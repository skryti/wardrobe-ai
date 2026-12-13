import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toPng } from 'html-to-image';
import { BookmarkCheck, Bookmark, Download, Loader2 } from 'lucide-react';
import type { Outfit, WardrobeItem } from '../../types';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { cn, needsBorder } from '../../lib/utils';
import { useApp } from '../../store/AppContext';
import ItemImage from '../common/ItemImage';
import { SourceBadge } from './ControlsPanel';

const SAVED_KEY = 'wardrobe-ai:saved-looks';

interface SavedLook {
  id: string;
  title: string;
  item_ids: string[];
  saved_at: string;
}

function saveLook(outfit: Outfit, ids: string[]): void {
  let list: SavedLook[] = [];
  try {
    list = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') as SavedLook[];
  } catch {
    list = [];
  }
  list = [{ id: outfit.id, title: outfit.title, item_ids: ids, saved_at: new Date().toISOString() }, ...list.filter((l) => l.id !== outfit.id)].slice(0, 24);
  localStorage.setItem(SAVED_KEY, JSON.stringify(list));
}

interface TileProps {
  item: WardrobeItem;
  label: string;
  tilt: number;
  className?: string;
  flex?: number;
  /** Small accessory tile: cover-fit photo and a name-only caption. */
  compact?: boolean;
}

function Tile({ item, label, tilt, className, flex, compact }: TileProps) {
  return (
    <motion.figure
      variants={staggerItem}
      style={{ rotate: tilt, flex }}
      className={cn(
        'relative m-0 min-h-0 min-w-0 overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-[0_6px_18px_-8px_rgba(17,24,39,0.22),0_1px_2px_rgba(17,24,39,0.05)]',
        className,
      )}
    >
      <ItemImage
        src={item.image_url}
        alt={item.name}
        category={item.category}
        type={item.type}
        colorHex={item.color_hex}
        contain={!compact}
        className={cn('absolute bottom-7 !bg-white', compact ? 'inset-x-0 top-0' : 'inset-x-2 top-2')}
      />
      <figcaption className="absolute inset-x-0 bottom-0 flex h-7 items-center gap-1.5 border-t border-gray-100 bg-white px-2.5">
        <span
          className={cn('h-2 w-2 shrink-0 rounded-full', needsBorder(item.color_hex) && 'ring-1 ring-gray-300')}
          style={{ backgroundColor: item.color_hex }}
        />
        {!compact && <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.14em] text-ink-soft">{label}</span>}
        <span className={cn('truncate text-[9px] font-medium uppercase tracking-[0.08em]', compact ? 'text-ink-soft' : 'ml-auto text-muted-light')}>
          {item.name}
        </span>
      </figcaption>
    </motion.figure>
  );
}

interface Props {
  outfit: Outfit;
  fitNote?: string;
}

/** Editorial flat-lay mood board with colour swatch strip and PNG export. */
export default function FlatLayBoard({ outfit, fitNote }: Props) {
  const { toast } = useApp();
  const boardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [saved, setSaved] = useState(false);

  const ids = useMemo(
    () => [outfit.top, outfit.outerwear, outfit.bottom, outfit.footwear, ...outfit.accessories].filter((x): x is WardrobeItem => Boolean(x)).map((x) => x.id),
    [outfit],
  );
  const all = useMemo(
    () => [outfit.top, outfit.outerwear, outfit.bottom, outfit.footwear, ...outfit.accessories].filter((x): x is WardrobeItem => Boolean(x)),
    [outfit],
  );
  const swatches = useMemo(() => {
    const seen = new Set<string>();
    return all.filter((i) => {
      const k = i.color_hex.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [all]);

  const hasLayer = Boolean(outfit.outerwear);
  const leftCol: { item: WardrobeItem; label: string; weight: number; tilt: number }[] = [];
  const rightCol: { item: WardrobeItem; label: string; weight: number; tilt: number }[] = [];
  if (hasLayer && outfit.outerwear) leftCol.push({ item: outfit.outerwear, label: 'Layer', weight: 5, tilt: -1.2 });
  if (outfit.top) leftCol.push({ item: outfit.top, label: 'Top', weight: hasLayer ? 5 : 6, tilt: hasLayer ? 0.9 : -0.8 });
  if (outfit.bottom) rightCol.push({ item: outfit.bottom, label: 'Bottom', weight: hasLayer ? 7 : 10, tilt: 1 });
  if (outfit.footwear) (hasLayer ? rightCol : leftCol).push({ item: outfit.footwear, label: 'Footwear', weight: hasLayer ? 3 : 4, tilt: hasLayer ? -1 : 1.1 });
  const tilts = [-1.4, 1.2, -0.6];

  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

  const exportPng = async () => {
    if (!boardRef.current) return;
    setExporting(true);
    try {
      const url = await toPng(boardRef.current, { pixelRatio: 2, cacheBust: true, backgroundColor: '#FFFFFF' });
      const a = document.createElement('a');
      a.download = `wardrobe-ai-${outfit.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lookbook'}.png`;
      a.href = url;
      a.click();
      toast('Lookbook board exported as PNG', 'success');
    } catch {
      toast(
        'Export blocked: some garment photos come from servers that do not allow canvas capture. Upload your own photos for a clean export, or take a screenshot.',
        'error',
      );
    } finally {
      setExporting(false);
    }
  };

  const save = () => {
    try {
      saveLook(outfit, ids);
      setSaved(true);
      toast(`"${outfit.title}" saved to your looks`, 'success');
    } catch {
      toast('Could not save the look on this device', 'error');
    }
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Editorial flat-lay · export-ready at 2x</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={save} className="btn-secondary btn-sm">
            {saved ? <BookmarkCheck size={14} strokeWidth={1.75} className="text-sage-600" /> : <Bookmark size={14} strokeWidth={1.75} />}
            {saved ? 'Saved' : 'Save look'}
          </button>
          <button type="button" onClick={exportPng} disabled={exporting} className="btn-dark btn-sm">
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} strokeWidth={1.75} />}
            Export PNG
          </button>
        </div>
      </div>

      <div
        ref={boardRef}
        className="relative overflow-hidden rounded-2xl border border-gray-200 p-5 shadow-lift sm:p-7"
        style={{
          backgroundColor: '#FFFFFF',
          backgroundImage:
            'radial-gradient(900px 420px at 0% 0%, rgba(244,240,230,0.7), transparent 60%), radial-gradient(700px 380px at 100% 100%, rgba(238,242,255,0.55), transparent 60%), linear-gradient(rgba(17,24,39,0.025) 1px, transparent 1px)',
          backgroundSize: 'auto, auto, 100% 28px',
        }}
      >
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">The Lookbook · {outfit.occasion}</p>
            <h3 className="mt-1.5 font-serif text-4xl leading-[1.05] tracking-tight text-ink sm:text-[2.6rem]">{outfit.title}</h3>
          </div>
          <div className="shrink-0 pt-1 text-right">
            <p className="font-serif text-lg italic leading-none text-ink">Wardrobe AI</p>
            <div className="mt-2 flex justify-end">
              <SourceBadge source={outfit.source} />
            </div>
          </div>
        </header>

        <motion.div
          key={outfit.id}
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          className="mt-5 flex h-[440px] flex-col gap-3 sm:h-[540px]"
        >
          <div className="flex min-h-0 flex-1 gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {leftCol.map((t) => (
                <Tile key={t.item.id} item={t.item} label={t.label} tilt={t.tilt} flex={t.weight} />
              ))}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {rightCol.map((t) => (
                <Tile key={t.item.id} item={t.item} label={t.label} tilt={t.tilt} flex={t.weight} />
              ))}
            </div>
          </div>
          {outfit.accessories.length > 0 && (
            <div className="flex h-[27%] shrink-0 justify-center gap-3">
              {outfit.accessories.slice(0, 3).map((a, i) => (
                <Tile key={a.id} item={a} label="Accent" tilt={tilts[i % 3]} compact className="aspect-[1.15/1] h-full max-w-[33%] flex-1" />
              ))}
            </div>
          )}
        </motion.div>

        <div className="mt-5 border-t border-gray-200/80 pt-4">
          <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">Palette</p>
          <motion.ul variants={staggerContainer} initial="hidden" animate="show" key={`sw-${outfit.id}`} className="flex flex-wrap gap-x-4 gap-y-3">
            {swatches.map((s) => (
              <motion.li key={s.id} variants={staggerItem} className="flex items-center gap-2.5">
                <span
                  className={cn('h-9 w-9 rounded-lg shadow-inner', needsBorder(s.color_hex) && 'ring-1 ring-inset ring-gray-300')}
                  style={{ backgroundColor: s.color_hex }}
                />
                <span className="leading-tight">
                  <span className="block text-[11px] font-semibold text-ink-soft">{s.color}</span>
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-light">{s.color_hex}</span>
                </span>
              </motion.li>
            ))}
          </motion.ul>
        </div>

        <footer className="mt-5 space-y-2">
          {fitNote && (
            <p className="rounded-lg border border-gray-200/70 bg-ivory/70 px-3 py-1.5 text-[11px] leading-snug text-ink-soft">
              {fitNote}
            </p>
          )}
          <div className="flex items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
            <span className="truncate">
              {outfit.occasion} · {outfit.mood} · {date}
            </span>
            <span className="shrink-0 font-serif text-sm font-normal normal-case italic tracking-normal text-ink">Wardrobe AI</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
