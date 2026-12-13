import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, RotateCcw, ShieldCheck, Sparkles, Save, Cpu } from 'lucide-react';
import type { DetectedItem, ScanMode, ScanResult } from '../types';
import { ITEM_TYPES } from '../types';
import { downscaleImage, uid } from '../lib/utils';
import { pageMotion, staggerContainer } from '../lib/motion';
import { api } from '../services/api';
import { useApp } from '../store/AppContext';
import DropZone from '../components/upload/DropZone';
import ModeSelector from '../components/upload/ModeSelector';
import SampleChips from '../components/upload/SampleChips';
import ScanPreview from '../components/upload/ScanPreview';
import ScanSkeletons from '../components/upload/ScanSkeletons';
import DetectedItemCard from '../components/upload/DetectedItemCard';
import SaveSuccess from '../components/upload/SaveSuccess';
import { SCAN_SAMPLES, sleep, toUploadFile } from '../components/upload/samples';

type Phase = 'idle' | 'scanning' | 'review' | 'saving' | 'saved';
const MIN_SCAN_MS = 1600;

export default function UploadView() {
  const { addItems, setView, toast } = useApp();
  const [mode, setMode] = useState<ScanMode>('auto');
  const [phase, setPhase] = useState<Phase>('idle');
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [items, setItems] = useState<DetectedItem[]>([]);
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const previewRef = useRef<string | null>(null);
  const runRef = useRef(0);

  const releasePreview = useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
  }, []);

  useEffect(() => () => releasePreview(), [releasePreview]);

  const reset = useCallback(() => {
    runRef.current += 1;
    releasePreview();
    setPreview(null);
    setResult(null);
    setItems([]);
    setIncluded({});
    setHoverId(null);
    setPhase('idle');
  }, [releasePreview]);

  const handleFile = useCallback(
    async (file: File, modeOverride?: ScanMode) => {
      const run = ++runRef.current;
      const useMode = modeOverride ?? mode;
      releasePreview();
      const url = URL.createObjectURL(file);
      previewRef.current = url;
      setPreview(url);
      setResult(null);
      setItems([]);
      setPhase('scanning');
      try {
        const blob = await downscaleImage(file, 1024);
        const upload = toUploadFile(blob, file);
        const [res] = await Promise.all([api.scan(upload, useMode), sleep(MIN_SCAN_MS)]);
        if (run !== runRef.current) return;
        setResult(res);
        setItems(res.items);
        setIncluded(Object.fromEntries(res.items.map((i: DetectedItem) => [i.temp_id, true])));
        setPhase('review');
        if (res.items.length === 0) toast('No clothing detected. Try a clearer photo or add items manually.', 'info');
      } catch (err) {
        if (run !== runRef.current) return;
        toast(err instanceof Error ? err.message : 'Scan failed. Please try again.', 'error');
        reset();
      }
    },
    [mode, releasePreview, reset, toast],
  );

  const patchItem = (id: string, patch: Partial<DetectedItem>) =>
    setItems((prev) => prev.map((i) => (i.temp_id === id ? { ...i, ...patch } : i)));

  const removeItem = (id: string) => setItems((prev) => prev.filter((i) => i.temp_id !== id));

  const addManual = () => {
    const id = uid('manual');
    const item: DetectedItem = {
      temp_id: id,
      name: 'New piece',
      category: 'Tops',
      type: ITEM_TYPES.Tops[0],
      color: 'Grey',
      color_hex: '#9CA3AF',
      formality: 'Casual',
      season: 'All-Season',
      occasion: 'College / Everyday',
      warmth: 1,
      fit: 'regular',
      gender: 'unisex',
      confidence: 1,
      bbox: null,
      image_url: null,
    };
    setItems((prev) => [...prev, item]);
    setIncluded((prev) => ({ ...prev, [id]: true }));
  };

  const chosen = useMemo(() => items.filter((i) => included[i.temp_id] !== false), [items, included]);

  const save = async () => {
    if (!result || chosen.length === 0) return;
    setPhase('saving');
    try {
      await addItems(
        chosen.map((i) => ({
          name: i.name.trim() || `${i.color} ${i.type}`,
          category: i.category,
          type: i.type,
          color: i.color,
          color_hex: i.color_hex,
          season: i.season,
          occasion: i.occasion,
          formality: i.formality,
          warmth: i.warmth,
          fit: i.fit,
          gender: i.gender,
          image_url: i.image_url ?? result.image_url ?? '',
        })),
      );
      setSavedCount(chosen.length);
      setPhase('saved');
    } catch {
      // AppContext.addItems already surfaces an error toast; return to the review step so nothing is lost.
      setPhase('review');
    }
  };

  const scanning = phase === 'scanning';
  const showWorkspace = phase === 'scanning' || phase === 'review' || phase === 'saving';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-8 flex flex-col gap-5 sm:mb-10 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow mb-3 flex items-center gap-1.5">
            <Sparkles size={13} strokeWidth={1.75} className="text-accent" /> AI Scanner
          </p>
          <h1 className="heading-serif text-4xl sm:text-5xl lg:text-6xl">Smart Upload &amp; Multi-Item Scanner</h1>
          <p className="mt-3 text-base text-muted sm:text-lg">
            Snap one piece or a full outfit. We isolate what is being worn, read colors and fabrics, and let you confirm
            every detail before it joins your closet.
          </p>
        </div>
        <span className="chip self-start bg-ivory lg:self-end">
          <ShieldCheck size={14} strokeWidth={1.75} className="text-sage-600" />
          Images are resized to 1024px and processed by your own backend
        </span>
      </header>

      <AnimatePresence mode="wait">
        {phase === 'idle' && (
          <motion.div key="idle" {...pageMotion} className="mx-auto max-w-3xl space-y-8">
            <section aria-label="Scan mode">
              <p className="eyebrow mb-3">Scan mode</p>
              <ModeSelector value={mode} onChange={setMode} />
            </section>
            <DropZone onFile={(f) => handleFile(f)} />
            <SampleChips
              samples={SCAN_SAMPLES}
              onPick={(file, s) => {
                const m: ScanMode = s.kind === 'outfit' ? 'outfit' : 'single';
                setMode(m);
                void handleFile(file, m);
              }}
            />
          </motion.div>
        )}

        {showWorkspace && preview && (
          <motion.div key="work" {...pageMotion} className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="lg:sticky lg:top-24">
                <ScanPreview
                  src={preview}
                  scanning={scanning}
                  items={items}
                  included={included}
                  hoverId={hoverId}
                  onHover={setHoverId}
                />
                {result && !scanning && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-4 rounded-2xl border border-line bg-surface p-4"
                  >
                    <span className={result.source === 'gemini' ? 'badge-ai' : 'badge-laundry'}>
                      <Cpu size={12} strokeWidth={1.75} />
                      {result.source === 'gemini' ? 'Gemini Vision' : 'Offline heuristic'}
                    </span>
                    {result.notes && <p className="mt-2 text-xs leading-relaxed text-muted">{result.notes}</p>}
                  </motion.div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="eyebrow mb-1.5">{scanning ? 'Analyzing' : 'Confirm details'}</p>
                  <h2 className="heading-serif text-2xl sm:text-3xl">
                    {scanning
                      ? 'Looking for garments…'
                      : `${items.length} ${items.length === 1 ? 'piece' : 'pieces'} detected`}
                  </h2>
                </div>
                <div className="flex gap-2">
                  {!scanning && (
                    <button type="button" className="btn-secondary btn-sm" onClick={addManual}>
                      <Plus size={14} strokeWidth={1.75} /> Add item manually
                    </button>
                  )}
                  <button type="button" className="btn-ghost btn-sm" onClick={reset}>
                    <RotateCcw size={14} strokeWidth={1.75} /> Start over
                  </button>
                </div>
              </div>

              {scanning ? (
                <ScanSkeletons count={3} />
              ) : (
                <>
                  <motion.div
                    variants={staggerContainer}
                    initial="hidden"
                    animate="show"
                    className="space-y-4"
                  >
                    <AnimatePresence initial={false}>
                      {items.map((item) => (
                        <DetectedItemCard
                          key={item.temp_id}
                          item={item}
                          fallbackImage={result?.image_url ?? preview}
                          included={included[item.temp_id] !== false}
                          hovered={hoverId === item.temp_id}
                          onToggle={() =>
                            setIncluded((p) => ({ ...p, [item.temp_id]: p[item.temp_id] === false }))
                          }
                          onChange={(patch) => patchItem(item.temp_id, patch)}
                          onRemove={() => removeItem(item.temp_id)}
                          onHover={setHoverId}
                        />
                      ))}
                    </AnimatePresence>
                  </motion.div>

                  {items.length === 0 && (
                    <div className="card-muted px-6 py-10 text-center text-sm text-muted">
                      Nothing left to save. Add an item manually or start over with another photo.
                    </div>
                  )}

                  <div className="sticky bottom-[4.5rem] z-10 mt-6 flex justify-end">
                    <button
                      type="button"
                      className="btn-primary px-6 py-3 shadow-lift"
                      disabled={chosen.length === 0 || phase === 'saving'}
                      onClick={save}
                    >
                      <Save size={16} strokeWidth={1.75} />
                      {phase === 'saving' ? 'Saving…' : `Save All to Wardrobe (${chosen.length})`}
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}

        {phase === 'saved' && (
          <motion.div key="saved" {...pageMotion}>
            <SaveSuccess count={savedCount} onViewWardrobe={() => setView('wardrobe')} onScanAnother={reset} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
