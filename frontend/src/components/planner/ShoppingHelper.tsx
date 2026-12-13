import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Cpu, RotateCcw } from 'lucide-react';
import type { Category, ShoppingAnalysis, ShoppingPair } from '../../types';
import { cn, downscaleImage, needsBorder } from '../../lib/utils';
import { pageMotion, staggerContainer, staggerItem } from '../../lib/motion';
import { api } from '../../services/api';
import { useApp } from '../../store/AppContext';
import DropZone from '../upload/DropZone';
import SampleChips from '../upload/SampleChips';
import ScanPreview from '../upload/ScanPreview';
import { SHOP_SAMPLES, sleep, toUploadFile } from '../upload/samples';
import ItemImage from '../common/ItemImage';
import ScoreRing, { scoreTone } from './ScoreRing';

const GROUP_ORDER: Category[] = ['Bottoms', 'Footwear', 'Accessories', 'Tops'];
const VERDICT_STYLE = {
  Buy: 'bg-sage-50 text-sage-700 ring-sage-100',
  Consider: 'bg-amber-50 text-amber-700 ring-amber-100',
  Skip: 'bg-ivory text-muted ring-line',
} as const;

const STATUS = ['Identifying the piece…', 'Reading color & cut…', 'Checking your closet…'];

export default function ShoppingHelper() {
  const { toast } = useApp();
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<ShoppingAnalysis | null>(null);
  const previewRef = useRef<string | null>(null);
  const runRef = useRef(0);

  const release = useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
  }, []);
  useEffect(() => () => release(), [release]);

  const reset = () => {
    runRef.current += 1;
    release();
    setPreview(null);
    setAnalysis(null);
    setLoading(false);
  };

  const analyze = async (file: File) => {
    const run = ++runRef.current;
    release();
    const url = URL.createObjectURL(file);
    previewRef.current = url;
    setPreview(url);
    setAnalysis(null);
    setLoading(true);
    try {
      const blob = await downscaleImage(file, 1024);
      const [res] = await Promise.all([api.analyzePurchase(toUploadFile(blob, file)), sleep(1400)]);
      if (run !== runRef.current) return;
      setAnalysis(res);
    } catch (err) {
      if (run !== runRef.current) return;
      toast(err instanceof Error ? err.message : 'Could not analyze that photo.', 'error');
      reset();
      return;
    }
    setLoading(false);
  };

  const groups: { category: Category; pairs: ShoppingPair[] }[] = analysis
    ? GROUP_ORDER.map((category) => ({ category, pairs: analysis.compatibility.pairs.filter((p) => p.item.category === category) })).filter((g) => g.pairs.length > 0)
    : [];

  return (
    <AnimatePresence mode="wait">
      {!preview && (
        <motion.div key="drop" {...pageMotion} className="mx-auto max-w-3xl space-y-8">
          <DropZone
            onFile={analyze}
            title="Drop the item you are thinking of buying"
            hint="A product photo or screenshot works best · JPG, PNG or WEBP"
          />
          <SampleChips samples={SHOP_SAMPLES} onPick={(f) => void analyze(f)} />
        </motion.div>
      )}

      {preview && (
        <motion.div key="analysis" {...pageMotion} className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="space-y-4 lg:sticky lg:top-24">
              <ScanPreview src={preview} scanning={loading} statusMessages={STATUS} />
              {analysis && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card flex items-center gap-4 p-4">
                  <ItemImage
                    src={analysis.image_url ?? analysis.detected.image_url ?? preview}
                    alt={analysis.detected.name}
                    category={analysis.detected.category}
                    type={analysis.detected.type}
                    colorHex={analysis.detected.color_hex}
                    className="h-20 w-20 shrink-0 rounded-xl border border-line"
                  />
                  <div className="min-w-0">
                    <p className="eyebrow mb-1">Detected</p>
                    <p className="truncate text-base font-semibold">{analysis.detected.name}</p>
                    <p className="text-xs text-muted">{analysis.detected.category} · {analysis.detected.type}</p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-soft">
                      <span
                        className={cn('h-3.5 w-3.5 rounded-full border', needsBorder(analysis.detected.color_hex) ? 'border-gray-300' : 'border-line')}
                        style={{ backgroundColor: analysis.detected.color_hex }}
                      />
                      {analysis.detected.color}
                    </p>
                  </div>
                </motion.div>
              )}
              <button type="button" className="btn-ghost btn-sm" onClick={reset}>
                <RotateCcw size={14} strokeWidth={1.75} /> Analyze another
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            {loading || !analysis ? (
              <div className="space-y-5" aria-hidden="true">
                <div className="skeleton h-24" />
                <div className="card flex items-center gap-6 p-6">
                  <div className="skeleton h-40 w-40 shrink-0 !rounded-full" />
                  <div className="flex-1 space-y-3">
                    <div className="skeleton h-6 w-1/2" />
                    <div className="skeleton h-4 w-full" />
                    <div className="skeleton h-4 w-3/4" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-44" />)}
                </div>
              </div>
            ) : (
              <motion.div variants={staggerContainer} initial="hidden" animate="show" className="space-y-6">
                <motion.div variants={staggerItem} className="flex items-center justify-between">
                  <div>
                    <p className="eyebrow mb-1.5">Verdict</p>
                    <span className={cn('inline-flex items-center rounded-full px-4 py-1.5 font-serif text-2xl ring-1 ring-inset', VERDICT_STYLE[analysis.verdict])}>
                      {analysis.verdict}
                    </span>
                  </div>
                  <span className="badge-ai"><Cpu size={12} strokeWidth={1.75} />{analysis.source === 'gemini' ? 'Gemini Vision' : analysis.source === 'rules' ? 'Rules engine' : 'On-device engine'}</span>
                </motion.div>
                <motion.p variants={staggerItem} className="-mt-3 text-sm leading-relaxed text-ink-soft">{analysis.verdict_reason}</motion.p>

                {analysis.duplicate_alert.is_duplicate ? (
                  <motion.div variants={staggerItem} role="alert" className="rounded-2xl border border-amber-100 bg-amber-50 p-5">
                    <div className="flex items-start gap-3">
                      <AlertTriangle size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-amber-600" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-amber-700">Duplicate alert</p>
                        <p className="mt-0.5 text-sm text-ink-soft">{analysis.duplicate_alert.message}</p>
                        <div className="mt-3 flex flex-wrap gap-2.5">
                          {analysis.duplicate_alert.similar_items.map((s) => (
                            <div key={s.id} className="w-20">
                              <ItemImage src={s.image_url} alt={s.name} category={s.category} type={s.type} colorHex={s.color_hex} className="h-20 w-20 rounded-xl border border-amber-100" />
                              <p className="mt-1 truncate text-[11px] text-ink-soft">{s.name}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div variants={staggerItem} className="flex items-center gap-3 rounded-2xl border border-sage-100 bg-sage-50 p-4">
                    <CheckCircle2 size={20} strokeWidth={1.75} className="shrink-0 text-sage-600" />
                    <div>
                      <p className="text-sm font-semibold text-sage-700">No duplicates</p>
                      <p className="text-sm text-ink-soft">{analysis.duplicate_alert.message || 'Nothing similar in your closet yet.'}</p>
                    </div>
                  </motion.div>
                )}

                <motion.div variants={staggerItem} className="card p-5 sm:p-6">
                  <p className="eyebrow mb-4">Closet compatibility</p>
                  <div className="flex flex-col items-center gap-6 sm:flex-row">
                    <ScoreRing value={analysis.compatibility.score} />
                    <div>
                      <p className="heading-serif text-2xl sm:text-3xl">{scoreTone(analysis.compatibility.score).label}</p>
                      <p className="mt-2 text-sm leading-relaxed text-muted">{analysis.compatibility.summary}</p>
                    </div>
                  </div>

                  {groups.length > 0 && (
                    <div className="mt-6 space-y-5 border-t border-line pt-5">
                      {groups.map((g) => (
                        <div key={g.category}>
                          <p className="eyebrow mb-3">Pairs with your {g.category.toLowerCase()}</p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {g.pairs.map((p) => (
                              <div key={p.item.id} className="card-muted card-hover flex gap-3 p-3">
                                <ItemImage src={p.item.image_url} alt={p.item.name} category={p.item.category} type={p.item.type} colorHex={p.item.color_hex} className="h-16 w-16 shrink-0 rounded-xl border border-line" />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold">{p.item.name}</p>
                                  <p className="mt-0.5 text-xs leading-snug text-muted">{p.reason}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
