import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Fit, StyleGender, TryOnResult, WardrobeItem } from '../../types';
import { api } from '../../services/api';
import { useApp } from '../../store/AppContext';
import { REAL_MODELS } from './models';
import ModelPicker from './ModelPicker';
import type { UploadedModelPhoto } from './ModelPicker';
import TryOnStage from './TryOnStage';
import type { StageView } from './TryOnStage';

interface Props {
  items: WardrobeItem[];
  gender: StyleGender;
  fit: Fit;
}

export default function TryOnPanel({ items, gender, fit }: Props) {
  const { toast } = useApp();
  const [selectedId, setSelectedId] = useState(() => REAL_MODELS.find((m) => m.gender === gender)?.id ?? REAL_MODELS[0].id);
  const [userPhoto, setUserPhoto] = useState<UploadedModelPhoto | null>(null);
  const [rendering, setRendering] = useState(false);
  const [rendered, setRendered] = useState<TryOnResult | null>(null);
  const [view, setView] = useState<StageView>('lookbook');
  const seq = useRef(0);
  const photoUrlRef = useRef<string | null>(null);

  // Sync preset selection when the header Women's/Men's toggle changes (unless user uploaded their own photo).
  useEffect(() => {
    setSelectedId((prev) => {
      if (prev === 'custom-photo' && userPhoto) return prev;
      const match = REAL_MODELS.find((m) => m.id === prev && m.gender === gender);
      return match ? prev : REAL_MODELS.find((m) => m.gender === gender)?.id ?? REAL_MODELS[0].id;
    });
  }, [gender, userPhoto]);

  const activeModel = useMemo(
    () => REAL_MODELS.find((m) => m.id === selectedId && m.gender === gender) ?? REAL_MODELS.find((m) => m.gender === gender) ?? REAL_MODELS[0],
    [selectedId, gender],
  );

  const itemIds = items.map((i) => i.id);
  const usingCustom = Boolean(userPhoto && selectedId === 'custom-photo');
  const stageModelUrl = usingCustom && userPhoto ? userPhoto.url : activeModel.photoUrl;
  const stageModelLabel = usingCustom ? 'Your Photo' : `${activeModel.name} · ${activeModel.bodyLabel}`;

  // Clear previously rendered look whenever outfit items, model, fit, or uploaded photo changes.
  const signature = `${itemIds.join(',')}|${selectedId}|${fit}|${usingCustom && userPhoto ? userPhoto.url : ''}`;
  useEffect(() => {
    seq.current += 1;
    setRendered(null);
    setView('lookbook');
    setRendering(false);
  }, [signature]);

  useEffect(
    () => () => {
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    },
    [],
  );

  const pickPhoto = (file: File) => {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    const url = URL.createObjectURL(file);
    photoUrlRef.current = url;
    setUserPhoto({ file, url });
    setSelectedId('custom-photo');
  };

  const clearPhoto = () => {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    photoUrlRef.current = null;
    setUserPhoto(null);
    setSelectedId(REAL_MODELS.find((m) => m.gender === gender)?.id ?? REAL_MODELS[0].id);
    setRendered(null);
    toast('Photo cleared', 'success');
  };

  const createLook = async () => {
    if (itemIds.length === 0) {
      toast('Select at least one garment from your wardrobe first.', 'info');
      return;
    }
    const mine = ++seq.current;
    setRendering(true);
    try {
      const res = await api.tryOn({
        item_ids: itemIds,
        fit,
        body_shape: activeModel.bodyShape,
        body_label: usingCustom ? 'Exact proportions from uploaded photo' : activeModel.bodyLabel,
        model_photo_url: usingCustom ? undefined : activeModel.photoUrl,
        photo: usingCustom && userPhoto ? userPhoto.file : null,
      });
      if (mine !== seq.current) return;
      if (res.image_url) {
        setRendered(res);
        setView('rendered');
        toast('Your studio look is ready', 'success');
      } else {
        setRendered(res);
        setView('lookbook');
        toast(res.message || 'Try-on unavailable — showing selected model and pieces.', 'info');
      }
    } catch (e) {
      if (mine !== seq.current) return;
      toast(e instanceof Error ? e.message : 'Could not generate look right now.', 'error');
    } finally {
      if (mine === seq.current) setRendering(false);
    }
  };

  return (
    <section className="card space-y-5 p-5 sm:p-6" aria-label="Choose model and see final look">
      <div>
        <p className="eyebrow">Step 2 · Choose Model &amp; See Final Look</p>
        <h2 className="heading-serif mt-1 text-3xl">Virtual try-on</h2>
      </div>

      <ModelPicker
        gender={gender}
        selectedId={selectedId}
        userPhoto={userPhoto}
        onSelectModel={setSelectedId}
        onPickPhoto={pickPhoto}
        onClearPhoto={clearPhoto}
      />

      <TryOnStage
        modelPhotoUrl={stageModelUrl}
        modelLabel={stageModelLabel}
        items={items}
        activeFit={fit}
        rendering={rendering}
        rendered={rendered}
        view={view}
        onView={setView}
      />

      {rendered?.stylist_critique && (
        <div className="rounded-xl border border-line bg-ivory/60 px-4 py-3 text-xs">
          <p className="font-semibold text-ink">AI Stylist Feedback</p>
          <p className="mt-1 leading-relaxed text-muted">{rendered.stylist_critique}</p>
        </div>
      )}

      <button
        type="button"
        onClick={() => void createLook()}
        disabled={rendering || items.length === 0}
        className="btn-primary relative w-full overflow-hidden py-3.5 text-sm font-semibold"
      >
        {rendering && (
          <span className="absolute inset-0 animate-shimmer bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.28),transparent)] bg-[length:240px_100%]" />
        )}
        <Sparkles size={17} strokeWidth={1.75} className="relative" />
        <span className="relative">{rendering ? 'Creating Look…' : 'Create Look'}</span>
      </button>
    </section>
  );
}
