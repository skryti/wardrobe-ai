import { useEffect, useMemo, useRef, useState } from 'react';
import type { Fit, Outfit, StyleGender, WardrobeItem } from '../types';
import { STORAGE_KEYS } from '../lib/config';
import { isOuterwear } from '../lib/utils';
import { useApp } from '../store/AppContext';
import DiyPicker, { EMPTY_SELECTION, selectionIds } from '../components/studio/DiyPicker';
import type { DiySelection } from '../components/studio/DiyPicker';
import Segmented from '../components/studio/Segmented';
import TryOnPanel from '../components/tryon/TryOnPanel';

function readStoredGender(): StyleGender {
  try {
    const v = window.localStorage.getItem(STORAGE_KEYS.gender);
    if (v === 'men' || v === 'women') return v;
  } catch {
    /* ignore */
  }
  return 'women';
}

function selectionFromOutfit(o: Outfit): DiySelection {
  return {
    top: o.top?.id ?? null,
    layer: o.outerwear?.id ?? null,
    bottom: o.bottom?.id ?? null,
    footwear: o.footwear?.id ?? null,
    accessories: o.accessories.slice(0, 3).map((a) => a.id),
  };
}

function defaultSelectionFor(pool: WardrobeItem[]): DiySelection {
  const clean = pool.filter((i) => i.status === 'Clean');
  const top = clean.find((i) => i.category === 'Tops' && !isOuterwear(i))?.id ?? null;
  const bottom = clean.find((i) => i.category === 'Bottoms')?.id ?? null;
  const footwear = clean.find((i) => i.category === 'Footwear')?.id ?? null;
  return { top, layer: null, bottom, footwear, accessories: [] };
}

export default function StudioView() {
  const { items, itemsLoading, studioOutfit } = useApp();

  const [gender, setGenderState] = useState<StyleGender>(readStoredGender);
  const [fit, setFit] = useState<Fit>('regular');
  const [selection, setSelection] = useState<DiySelection>(() =>
    studioOutfit ? selectionFromOutfit(studioOutfit) : EMPTY_SELECTION,
  );

  const adoptedId = useRef<string | null>(studioOutfit?.id ?? null);
  const initialized = useRef(false);

  const genderItems = useMemo(() => {
    const filtered = items.filter((i) => i.gender === gender || i.gender === 'unisex');
    return filtered.length ? filtered : items;
  }, [items, gender]);

  // Adopt outfit handed over from Home ("Open in Try-On Studio").
  useEffect(() => {
    if (!studioOutfit || studioOutfit.id === adoptedId.current) return;
    adoptedId.current = studioOutfit.id;
    setSelection(selectionFromOutfit(studioOutfit));
    initialized.current = true;
  }, [studioOutfit]);

  // Pre-select a clean default outfit once items load if nothing is selected yet.
  useEffect(() => {
    if (initialized.current || itemsLoading || genderItems.length === 0) return;
    if (selectionIds(selection).length === 0) {
      setSelection(defaultSelectionFor(genderItems));
    }
    initialized.current = true;
  }, [itemsLoading, genderItems, selection]);

  const setGender = (next: StyleGender) => {
    if (next === gender) return;
    setGenderState(next);
    try {
      window.localStorage.setItem(STORAGE_KEYS.gender, next);
    } catch {
      /* ignore */
    }
    const nextPool = items.filter((i) => i.gender === next || i.gender === 'unisex');
    setSelection(defaultSelectionFor(nextPool.length ? nextPool : items));
  };

  const selectedItems = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i]));
    return selectionIds(selection)
      .map((id) => byId.get(id))
      .filter((x): x is WardrobeItem => Boolean(x));
  }, [items, selection]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow">Virtual Try-On Studio</p>
          <h1 className="heading-serif mt-2 text-4xl sm:text-5xl">Pick your outfit. See it on your body type.</h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
            Select pieces directly from your wardrobe, pick your garment fit, choose a studio model or upload your own photo,
            and click Create Look.
          </p>
        </div>

        <div className="shrink-0 self-start sm:self-end">
          <Segmented
            layoutId="studio-gender-pill"
            ariaLabel="Wardrobe collection"
            value={gender}
            onChange={setGender}
            options={[
              { value: 'women', label: "Women's" },
              { value: 'men', label: "Men's" },
            ]}
          />
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <DiyPicker
          items={genderItems}
          selection={selection}
          onChange={setSelection}
          fit={fit}
          onFit={setFit}
          onClearAll={() => setSelection(EMPTY_SELECTION)}
        />

        <div className="lg:sticky lg:top-24">
          <TryOnPanel items={selectedItems} gender={gender} fit={fit} />
        </div>
      </div>
    </div>
  );
}
