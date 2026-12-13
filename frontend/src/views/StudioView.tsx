import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Mood, Occasion, Outfit, OutfitRating, WardrobeItem } from '../types';
import { api } from '../services/api';
import { useApp } from '../store/AppContext';
import ControlsPanel from '../components/studio/ControlsPanel';
import type { StudioMode } from '../components/studio/ControlsPanel';
import DiyPicker, { EMPTY_SELECTION, selectionIds } from '../components/studio/DiyPicker';
import type { DiySelection } from '../components/studio/DiyPicker';
import PreviewPanel from '../components/studio/PreviewPanel';
import RatingCard from '../components/studio/RatingCard';

function selectionFromOutfit(o: Outfit): DiySelection {
  return {
    top: o.top?.id ?? null,
    layer: o.outerwear?.id ?? null,
    bottom: o.bottom?.id ?? null,
    footwear: o.footwear?.id ?? null,
    accessories: o.accessories.slice(0, 3).map((a) => a.id),
  };
}

const EMPTY_RATING: OutfitRating = {
  score: 0,
  harmony: { scheme: 'Awaiting pieces', score: 0, palette: [], notes: '' },
  breakdown: [],
  advice: '',
};

export default function StudioView() {
  const { items, itemsLoading, city, weather, studioOutfit, setStudioOutfit, logWear, toast } = useApp();

  const [mode, setMode] = useState<StudioMode>('ai');
  const [occasion, setOccasion] = useState<Occasion>(studioOutfit?.occasion ?? 'College / Everyday');
  const [mood, setMood] = useState<Mood>(studioOutfit?.mood ?? 'Minimal & Clean');
  const [adaptWeather, setAdaptWeather] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [aiOutfit, setAiOutfit] = useState<Outfit | null>(studioOutfit);
  const [selection, setSelection] = useState<DiySelection>(studioOutfit ? selectionFromOutfit(studioOutfit) : EMPTY_SELECTION);
  const [diyRating, setDiyRating] = useState<OutfitRating | null>(null);
  const [rating, setRatingLoading] = useState(false);
  const [wearing, setWearing] = useState(false);

  const variant = useRef(0);
  const autoStarted = useRef(false);
  const scoreSeq = useRef(0);
  const adoptedId = useRef<string | null>(studioOutfit?.id ?? null);

  const generate = useCallback(
    async (bump: boolean) => {
      if (bump) variant.current += 1;
      setGenerating(true);
      try {
        const o = await api.recommend({ occasion, mood, adapt_weather: adaptWeather, city, variant: variant.current });
        adoptedId.current = o.id;
        setAiOutfit(o);
        setSelection(selectionFromOutfit(o));
        setStudioOutfit(o);
        setWearing(false);
      } catch (e) {
        toast(e instanceof Error ? e.message : 'The stylist could not build an outfit right now.', 'error');
      } finally {
        setGenerating(false);
      }
    },
    [occasion, mood, adaptWeather, city, setStudioOutfit, toast],
  );

  // Adopt an outfit handed over from another view (e.g. Home → "Open in Try-On Studio").
  useEffect(() => {
    if (!studioOutfit || studioOutfit.id === adoptedId.current) return;
    adoptedId.current = studioOutfit.id;
    setAiOutfit(studioOutfit);
    setSelection(selectionFromOutfit(studioOutfit));
    setOccasion(studioOutfit.occasion);
    setMood(studioOutfit.mood);
    setMode('ai');
    setWearing(false);
  }, [studioOutfit]);

  // Never leave the studio blank: auto-generate once the closet is ready.
  useEffect(() => {
    if (autoStarted.current || aiOutfit || itemsLoading || items.length === 0) return;
    autoStarted.current = true;
    void generate(false);
  }, [aiOutfit, itemsLoading, items.length, generate]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const ids = selectionIds(selection);
  const idsKey = ids.join(',');

  // Debounced rating for DIY selections.
  useEffect(() => {
    if (mode !== 'diy') {
      setRatingLoading(false);
      return;
    }
    const seq = ++scoreSeq.current;
    if (ids.length === 0) {
      setDiyRating(null);
      setRatingLoading(false);
      return;
    }
    setRatingLoading(true);
    const t = window.setTimeout(async () => {
      try {
        const r = await api.score({ item_ids: ids, occasion, city });
        if (seq === scoreSeq.current) setDiyRating(r);
      } catch (e) {
        if (seq === scoreSeq.current) toast(e instanceof Error ? e.message : 'Could not rate this combination.', 'error');
      } finally {
        if (seq === scoreSeq.current) setRatingLoading(false);
      }
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, idsKey, occasion, city]);

  const diyOutfit = useMemo<Outfit | null>(() => {
    const get = (id: string | null): WardrobeItem | null => (id ? byId.get(id) ?? null : null);
    const top = get(selection.top);
    const outerwear = get(selection.layer);
    const bottom = get(selection.bottom);
    const footwear = get(selection.footwear);
    const accessories = selection.accessories.map((a) => byId.get(a)).filter((x): x is WardrobeItem => Boolean(x));
    if (!top && !outerwear && !bottom && !footwear && accessories.length === 0) return null;
    const lead = [top, bottom].filter((x): x is WardrobeItem => Boolean(x)).map((x) => x.color);
    return {
      id: `diy-${idsKey}`,
      title: lead.length === 2 ? `${lead[0]} & ${lead[1]} Edit` : lead.length === 1 ? `${lead[0]} Edit` : 'Custom Mix',
      occasion,
      mood,
      top,
      outerwear,
      bottom,
      footwear,
      accessories,
      rationale: 'A hand-picked combination from your closet.',
      rating: diyRating ?? EMPTY_RATING,
      weather,
      source: 'local',
    };
  }, [selection, byId, occasion, mood, diyRating, weather, idsKey]);

  const outfit = mode === 'ai' ? aiOutfit : diyOutfit;
  const shownRating = mode === 'ai' ? aiOutfit?.rating ?? null : diyRating;
  const wearIds = outfit ? [outfit.top, outfit.outerwear, outfit.bottom, outfit.footwear, ...outfit.accessories].filter((x): x is WardrobeItem => Boolean(x)).map((x) => x.id) : [];

  const wear = async () => {
    if (!wearIds.length) return;
    setWearing(true);
    try {
      await logWear(wearIds);
      toast('Logged — wear counts updated for today’s look', 'success');
    } catch {
      setWearing(false);
    }
  };

  const switchMode = (m: StudioMode) => {
    if (m === 'diy' && aiOutfit && selectionIds(selection).length === 0) setSelection(selectionFromOutfit(aiOutfit));
    setMode(m);
    setWearing(false);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-8 max-w-2xl">
        <p className="eyebrow">Try-On Studio</p>
        <h1 className="heading-serif mt-2 text-5xl sm:text-6xl">Compose it. See it. Wear it.</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          Generate a look with the AI stylist or mix your own, then preview it as an editorial flat-lay and on a private
          avatar, studio model or body shape of your own.
        </p>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="space-y-6">
          <ControlsPanel
            mode={mode}
            onMode={switchMode}
            occasion={occasion}
            onOccasion={setOccasion}
            mood={mood}
            onMood={setMood}
            adaptWeather={adaptWeather}
            onAdaptWeather={setAdaptWeather}
            weather={weather}
            city={city}
            generating={generating}
            onGenerate={() => void generate(true)}
            source={aiOutfit?.source ?? null}
          >
            <DiyPicker items={items} selection={selection} onChange={setSelection} />
          </ControlsPanel>

          <RatingCard
            rating={shownRating}
            loading={mode === 'ai' ? generating : rating}
            title={outfit?.title}
            rationale={mode === 'ai' ? aiOutfit?.rationale : undefined}
            canWear={wearIds.length > 0}
            wearing={wearing}
            onWear={() => void wear()}
          />
        </div>

        <div className="lg:sticky lg:top-24">
          <PreviewPanel outfit={outfit} loading={generating} onGenerate={() => void generate(true)} onDiy={() => switchMode('diy')} />
        </div>
      </div>
    </div>
  );
}
