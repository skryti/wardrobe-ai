import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Palette, Sparkles, UserRound, Users } from 'lucide-react';
import type { BodyParams, Outfit, TryOnResult, WardrobeItem } from '../../types';
import { api } from '../../services/api';
import { useApp } from '../../store/AppContext';
import { metricsFor, DEFAULT_BODY, figureLabel } from '../../lib/body';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { cn, needsBorder } from '../../lib/utils';
import ItemImage from '../common/ItemImage';
import Segmented from '../studio/Segmented';
import BodyBuilder from './BodyBuilder';
import type { FigureLook } from './avatars';
import { AVATARS, STUDIO_MODELS } from './avatars';
import type { LayerOutfit } from './GarmentLayers';
import ModelPicker from './ModelPicker';
import PhotoModeDrawer from './PhotoModeDrawer';
import type { PersonalPhoto } from './PhotoModeDrawer';
import TryOnStage from './TryOnStage';
import type { StageView } from './TryOnStage';
import { useAnimatedMetrics } from './useAnimatedMetrics';

type Source = 'avatar' | 'studio' | 'custom';

interface Props {
  outfit: Outfit;
}

function outfitItems(o: Outfit): WardrobeItem[] {
  return [o.top, o.outerwear, o.bottom, o.footwear, ...o.accessories].filter((x): x is WardrobeItem => Boolean(x));
}

function Legend({ items, compact }: { items: WardrobeItem[]; compact?: boolean }) {
  return (
    <div>
      <p className="eyebrow mb-2.5">Applied pieces</p>
      <motion.ul variants={staggerContainer} initial="hidden" animate="show" key={items.map((i) => i.id).join()} className={cn('gap-2', compact ? 'grid grid-cols-2 sm:grid-cols-3' : 'grid grid-cols-2 xl:grid-cols-1')}>
        {items.map((it) => (
          <motion.li key={it.id} variants={staggerItem} className="flex items-center gap-2.5 rounded-xl border border-line bg-surface p-1.5 pr-2.5">
            <ItemImage src={it.image_url} alt={it.name} category={it.category} type={it.type} colorHex={it.color_hex} contain className="h-11 w-9 shrink-0 rounded-lg" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[11px] font-semibold text-ink">{it.name}</span>
              <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted">
                <span className={cn('h-2 w-2 rounded-full', needsBorder(it.color_hex) && 'ring-1 ring-gray-300')} style={{ backgroundColor: it.color_hex }} />
                {it.type}
              </span>
            </span>
          </motion.li>
        ))}
      </motion.ul>
    </div>
  );
}

const STUDIO_BACKDROP = 'linear-gradient(180deg,#F8F7F4 0%,#EFEDE8 70%,#E6E3DC 100%)';
const CUSTOM_BACKDROP = 'linear-gradient(180deg,#F7F7F9 0%,#ECEDF2 100%)';

export default function TryOnPanel({ outfit }: Props) {
  const { toast } = useApp();
  const [source, setSource] = useState<Source>('avatar');
  const [avatarId, setAvatarId] = useState(AVATARS[0].id);
  const [studioId, setStudioId] = useState(STUDIO_MODELS[0].id);
  const [custom, setCustom] = useState<BodyParams>(DEFAULT_BODY);
  const [photoMode, setPhotoMode] = useState(false);
  const [photo, setPhoto] = useState<PersonalPhoto | null>(null);
  const [rendering, setRendering] = useState(false);
  const [rendered, setRendered] = useState<TryOnResult | null>(null);
  const [view, setView] = useState<StageView>('live');
  const seq = useRef(0);
  const photoUrlRef = useRef<string | null>(null);

  const avatar = AVATARS.find((a) => a.id === avatarId) ?? AVATARS[0];
  const studio = STUDIO_MODELS.find((s) => s.id === studioId) ?? STUDIO_MODELS[0];

  const active = useMemo(() => {
    if (source === 'avatar') return { look: avatar.look as FigureLook, body: avatar.body, backdrop: `linear-gradient(180deg, ${avatar.backdrop[0]}, ${avatar.backdrop[1]})`, kind: 'avatar' as const, id: avatar.id };
    if (source === 'studio') return { look: studio.look as FigureLook, body: studio.body, backdrop: STUDIO_BACKDROP, kind: 'studio' as const, id: studio.id };
    const look: FigureLook = { kind: 'person', skin: custom.skin_tone, hair: { style: 'short-textured', color: '#2E2622' } };
    return { look, body: custom, backdrop: CUSTOM_BACKDROP, kind: 'custom' as const, id: 'custom' };
  }, [source, avatar, studio, custom]);

  const target = useMemo(
    () => metricsFor(active.body),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active.body.shape, active.body.height_cm, active.body.waist_in],
  );
  const m = useAnimatedMetrics(target);

  const layers = useMemo<LayerOutfit>(
    () => ({ top: outfit.top, outerwear: outfit.outerwear, bottom: outfit.bottom, footwear: outfit.footwear, accessories: outfit.accessories }),
    [outfit],
  );
  const items = useMemo(() => outfitItems(outfit), [outfit]);
  const itemIds = items.map((i) => i.id);

  // any change to what is being previewed invalidates a previously rendered image
  const signature = `${itemIds.join(',')}|${active.id}|${JSON.stringify(active.body)}|${photo?.url ?? ''}|${photoMode}`;
  useEffect(() => {
    seq.current += 1;
    setRendered(null);
    setView('live');
    setRendering(false);
  }, [signature]);

  // revoke object URLs on unmount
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
    setPhoto({ file, url });
  };

  const clearPhoto = () => {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    photoUrlRef.current = null;
    setPhoto(null);
    setRendered(null);
    toast('Photo cleared', 'success');
  };

  const togglePhotoMode = (v: boolean) => {
    setPhotoMode(v);
    if (!v && photo) clearPhoto();
  };

  const render = async () => {
    const mine = ++seq.current;
    setRendering(true);
    const usePhoto = photoMode && photo;
    try {
      const res = await api.tryOn({
        item_ids: itemIds,
        model_kind: usePhoto ? 'photo' : active.kind,
        model_id: usePhoto ? 'photo' : active.id,
        body: active.body,
        photo: usePhoto ? photo.file : null,
      });
      if (mine !== seq.current) return;
      if (res.image_url && res.method !== 'local') {
        setRendered(res);
        setView('rendered');
        toast(res.method === 'gemini' ? 'AI-rendered look preview ready' : 'Composite look preview ready', 'success');
      } else {
        setRendered(null);
        toast(res.message || 'Showing the instant local layered preview.', 'info');
      }
    } catch (e) {
      if (mine !== seq.current) return;
      toast(e instanceof Error ? `${e.message} — showing the local layered preview.` : 'Render unavailable — showing the local layered preview.', 'error');
    } finally {
      if (mine === seq.current) setRendering(false);
    }
  };

  const heightLabel = figureLabel(active.body);
  const hasPhoto = photoMode && photo;

  const stage = (
    <TryOnStage
      m={m}
      look={active.look}
      outfit={layers}
      backdrop={active.backdrop}
      heightLabel={heightLabel}
      rendering={rendering}
      rendered={rendered}
      view={view}
      onView={setView}
    />
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          layoutId="tryon-source-pill"
          ariaLabel="Model source"
          value={source}
          onChange={setSource}
          options={[
            { value: 'avatar', label: 'Avatars', icon: <UserRound size={14} strokeWidth={1.75} /> },
            { value: 'studio', label: 'Studio Models', icon: <Users size={14} strokeWidth={1.75} /> },
            { value: 'custom', label: 'Body Builder', icon: <Palette size={14} strokeWidth={1.75} /> },
          ]}
        />
        <span className="text-xs text-muted">
          {source === 'avatar' ? `${avatar.name} · ${avatar.descriptor}` : source === 'studio' ? `${studio.name} · ${studio.descriptor}` : 'Drag the sliders — the figure morphs live'}
        </span>
      </div>

      {source === 'avatar' && <ModelPicker kind="avatar" value={avatarId} onChange={setAvatarId} />}
      {source === 'studio' && <ModelPicker kind="studio" value={studioId} onChange={setStudioId} />}
      {source === 'custom' && <BodyBuilder body={custom} onChange={setCustom} />}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_172px]">
        <div className={cn(hasPhoto && 'grid grid-cols-2 gap-3')}>
          {hasPhoto && photo && (
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-line bg-ivory shadow-soft">
              <img src={photo.url} alt="Your reference photo" className="h-full w-full object-cover" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/25 to-transparent p-3 pt-10">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">Styled with</p>
                <div className="flex flex-wrap gap-1.5">
                  {items.map((it) => (
                    <span key={it.id} className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-ink backdrop-blur">
                      <span className={cn('h-2 w-2 rounded-full', needsBorder(it.color_hex) && 'ring-1 ring-gray-300')} style={{ backgroundColor: it.color_hex }} />
                      {it.type}
                    </span>
                  ))}
                </div>
              </div>
              <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-muted backdrop-blur">On-device</span>
            </div>
          )}
          {stage}
        </div>
        <Legend items={items} compact={false} />
      </div>

      <PhotoModeDrawer enabled={photoMode} onToggle={togglePhotoMode} photo={photo} onPick={pickPhoto} onClear={clearPhoto} />

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={render} disabled={rendering || items.length === 0} className="btn-primary">
          <Sparkles size={16} strokeWidth={1.75} />
          {rendering ? 'Rendering…' : 'Render Look Preview'}
        </button>
        <p className="text-xs text-muted">The layered preview is instant and always on; rendering adds an AI or composite image when available.</p>
      </div>
    </div>
  );
}
