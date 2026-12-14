"""Photorealistic AI Virtual Try-On service (free-tier compatible, purely positive FLUX prompts).

Flow:
1. Loads the selected studio model image (`../frontend/public/models/...` or uploaded user
   photo bytes) AND every selected garment's actual product image (`../frontend/public/items/...`,
   `/uploads/...`, or URL).
2. Attaches the person image and all selected garment images to `gemini-3.5-flash-lite`
   (using `GEMINI_API_KEY` from `backend/.env`), returning strict JSON with `score`,
   `style_tags`, `stylist_feedback`, and `image_prompt` (45-65 words, purely positive visual
   descriptions only — zero negative phrasing that FLUX would hallucinate).
3. Fetches `https://image.pollinations.ai/prompt/{encoded_prompt}?width=576&height=1024&nologo=true&enhance=false&model=flux`
   with a 40-second timeout (`model=flux` ONLY, no `turbo` fallback), or falls back cleanly to
   the selected model portrait and garment cards alongside Gemini's styling feedback.
"""
from __future__ import annotations

import asyncio
import base64
import io
import logging
import re
import urllib.parse
from pathlib import Path
from typing import Optional

import httpx
from PIL import Image, ImageOps
from pydantic import BaseModel

import config
from models import OUTERWEAR_TYPES, Fit, TryOnResult, WardrobeItem
from services import gemini_ai

logger = logging.getLogger(__name__)

_MAX_IMAGE_BYTES = 10 * 1024 * 1024
_FRONTEND_PUBLIC = (config.BASE_DIR.parent / "frontend" / "public").resolve()

_CANONICAL_MODELS: dict[str, dict[str, str]] = {
    "women-aanya": {
        "name": "Aanya",
        "body_label": "Slim / Petite",
        "profile": "22-year-old Indian woman, slim petite build, straight dark brown shoulder-length hair, fair-wheatish skin",
    },
    "women-zara": {
        "name": "Zara",
        "body_label": "Pear-Shaped",
        "profile": "24-year-old Indian woman, pear-shaped build with fuller hips, wavy black ponytail, medium warm skin",
    },
    "women-naina": {
        "name": "Naina",
        "body_label": "Curvy / Hourglass",
        "profile": "25-year-old Indian woman, curvy hourglass build, long glossy black hair, wheatish skin",
    },
    "women-meera": {
        "name": "Meera",
        "body_label": "Chubby / Plus-Size",
        "profile": "26-year-old Indian woman, chubby plus-size build, soft dark brown layered hair, olive skin",
    },
    "men-aarav": {
        "name": "Aarav",
        "body_label": "Slim",
        "profile": "23-year-old Indian man, slim lean build, neat short black hair, wheatish skin",
    },
    "men-kabir": {
        "name": "Kabir",
        "body_label": "Athletic",
        "profile": "25-year-old Indian man, athletic broad-shouldered build, short textured black hair, medium warm skin",
    },
    "men-rohan": {
        "name": "Rohan",
        "body_label": "Broad / Heavy",
        "profile": "27-year-old Indian man, heavy broad build, short black hair with light stubble, warm tan skin",
    },
}

_FIT_LABELS: dict[str, str] = {
    "fitted": "fitted",
    "regular": "regular-fit",
    "oversized": "relaxed oversized",
    "extra-oversized": "boxy extra-oversized",
}

_SHAPE_PROMPTS: dict[str, str] = {
    "petite": "slim petite woman",
    "slim": "slim lean person",
    "pear": "pear-shaped woman with fuller hips",
    "athletic": "athletic broad-shouldered man",
    "hourglass": "curvy hourglass woman",
    "broad": "broad plus-size build",
}

_PROMPT_END = "sharp natural realistic face, clear eyes, 85mm e-commerce lookbook photography."
_NEG_PAREN_RE = re.compile(r"\([^)]*\b(?:no|not|never|without|avoid|zero)\b[^)]*\)", re.IGNORECASE)
_NEG_CLAUSE_RE = re.compile(r"(?:,\s*|\b)(?:no|not|never|without|avoid|zero)\s+[^.,;]+", re.IGNORECASE)
_FORBIDDEN_WORDS_RE = re.compile(
    r"\b(?:bikinis?|swimwear|lingerie|underwear|briefs|bodysuits?|gowns?|robes?)\b",
    re.IGNORECASE,
)


class _TryOnPromptSchema(BaseModel):
    score: float
    style_tags: list[str]
    stylist_feedback: str
    image_prompt: str


def _short_err(exc: Exception, limit: int = 180) -> str:
    msg = " ".join(str(exc).split())
    text = f"{type(exc).__name__}: {msg}" if msg else type(exc).__name__
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _canonical_profile(model_photo_url: str) -> Optional[str]:
    clean = (model_photo_url or "").split("?", 1)[0].lower()
    for key, info in _CANONICAL_MODELS.items():
        if key in clean:
            return info["profile"]
    return None


def _ordered_items(items: list[WardrobeItem]) -> list[WardrobeItem]:
    tops = [i for i in items if i.category == "Tops" and i.type not in OUTERWEAR_TYPES]
    outer = [i for i in items if i.category == "Tops" and i.type in OUTERWEAR_TYPES]
    bottoms = [i for i in items if i.category == "Bottoms"]
    accs = [i for i in items if i.category == "Accessories"]
    shoes = [i for i in items if i.category == "Footwear"]
    return [*tops, *outer, *bottoms, *accs, *shoes]


def _item_name_with_color(it: WardrobeItem) -> str:
    name_low = it.name.lower()
    if any(w.lower() in name_low for w in it.color.split() if len(w) > 2):
        return it.name
    return f"{it.color} {it.name}"


def _slot_label(item: WardrobeItem, fit: Fit) -> str:
    fit_txt = _FIT_LABELS.get(fit, "regular-fit")
    t_low = item.type.lower()
    n_low = item.name.lower()
    label = _item_name_with_color(item)
    if item.category == "Tops" and item.type in OUTERWEAR_TYPES:
        return f"outerwear {label} ({fit_txt})"
    if item.category == "Tops":
        return f"upper-body top {label} ({fit_txt})"
    if item.category == "Bottoms":
        return f"separate legwear {label}"
    if item.category == "Footwear":
        return f"shoes {label}"
    if "tie" in t_low or "tie" in n_low:
        return f"{label} knotted at collar"
    if "watch" in t_low:
        return f"{label} on wrist"
    if "necklace" in t_low:
        return f"{label} on neck"
    return label


def _sanitize_positive_prompt(raw_prompt: str, fallback_prompt: str) -> str:
    """Keep image_prompt purely positive and anchored with exact head-to-shoes framing."""
    text = " ".join((raw_prompt or "").replace('"', "").split())
    text = _NEG_PAREN_RE.sub("", text)
    text = _NEG_CLAUSE_RE.sub("", text)
    text = _FORBIDDEN_WORDS_RE.sub("", text)
    text = re.sub(r"\s*,\s*,+", ", ", text)
    text = re.sub(r"\s+([,.;])", r"\1", text)
    text = re.sub(r"\s+", " ", text).strip(" ,.;")
    if len(text.split()) < 14:
        return fallback_prompt
    low = text.lower()
    if not low.startswith("wide-angle"):
        text = (
            "Wide-angle full-body studio fashion photograph standing alone from head down to shoes "
            f"on a clean light-grey studio floor, {text}"
        )
    elif "grey studio floor" not in low:
        text = text.rstrip(" .,") + ", standing on a clean light-grey studio floor"
    if "85mm" not in text.lower():
        text = text.rstrip(" .,") + f", {_PROMPT_END}"
    elif not text.endswith("."):
        text += "."
    return text


def _format_critique(feedback: str, score: Optional[float] = None, tags: Optional[list[str]] = None) -> str:
    clean_fb = " ".join((feedback or "").split()).strip()
    clean_tags = [t.strip() for t in (tags or []) if t and t.strip()][:3]
    meta: list[str] = []
    if score is not None and 0.0 <= score <= 10.0:
        meta.append(f"Score: {score:.1f}/10")
    if clean_tags:
        meta.append(" · ".join(clean_tags))
    if meta and clean_fb:
        return f"{clean_fb} ({' | '.join(meta)})"
    return clean_fb or "Balanced studio combination tailored to your selected model and garment fit."


def _open_under(root: Path, rel_path: str) -> Optional[Image.Image]:
    try:
        resolved_root = root.resolve()
        clean = rel_path.split("?", 1)[0].lstrip("/")
        target = (resolved_root / clean).resolve()
        if resolved_root not in target.parents or not target.is_file():
            return None
        with Image.open(target) as im:
            return ImageOps.exif_transpose(im).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        logger.debug("Local image open failed for %s: %s", rel_path, exc)
        return None


def _decode_data_url(data_url: str) -> Optional[Image.Image]:
    try:
        _, payload = data_url.split(",", 1)
        raw = base64.b64decode(payload)
        if len(raw) > _MAX_IMAGE_BYTES:
            return None
        with Image.open(io.BytesIO(raw)) as im:
            return ImageOps.exif_transpose(im).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        logger.debug("Data URL decode failed: %s", exc)
        return None


async def _fetch_image(client: httpx.AsyncClient, url: str) -> Optional[Image.Image]:
    if not url:
        return None
    try:
        if url.startswith("data:image/"):
            return await asyncio.to_thread(_decode_data_url, url)

        parsed = urllib.parse.urlparse(url)
        path_only = parsed.path if parsed.scheme else url.split("?", 1)[0]

        if path_only.startswith("/uploads/") or path_only.startswith("uploads/"):
            rel = path_only.split("uploads/", 1)[1]
            return await asyncio.to_thread(_open_under, config.UPLOAD_DIR, rel)
        if path_only.startswith(("/items/", "/models/", "items/", "models/")):
            return await asyncio.to_thread(_open_under, _FRONTEND_PUBLIC, path_only)
        if url.startswith(("http://", "https://")):
            resp = await client.get(url)
            resp.raise_for_status()
            if len(resp.content) > _MAX_IMAGE_BYTES:
                return None
            with Image.open(io.BytesIO(resp.content)) as im:
                return ImageOps.exif_transpose(im).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        logger.info("Skipping image %s: %s", url[:80], exc)
    return None


async def load_person_image(photo: Optional[Image.Image], model_photo_url: str = "") -> Optional[Image.Image]:
    if photo is not None:
        return photo.convert("RGB")
    if not model_photo_url:
        return None
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, headers={"User-Agent": "WardrobeAI/1.0"}) as client:
        return await _fetch_image(client, model_photo_url)


async def _fetch_all(items: list[WardrobeItem]) -> list[Optional[Image.Image]]:
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, headers={"User-Agent": "WardrobeAI/1.0"}) as client:
        return list(await asyncio.gather(*(_fetch_image(client, it.image_url) for it in items)))


def _to_data_url(raw_bytes: bytes) -> str:
    """Validate image bytes with Pillow, normalize to JPEG, and encode as a base64 data URL."""
    with Image.open(io.BytesIO(raw_bytes)) as im:
        rgb = ImageOps.exif_transpose(im).convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=92, optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/jpeg;base64,{b64}"


def _fallback_prompt_and_critique(
    ordered: list[WardrobeItem],
    fit: Fit,
    body_shape: str,
    body_label: str,
    canonical: Optional[str],
) -> tuple[str, str]:
    fit_txt = _FIT_LABELS.get(fit, "regular-fit")
    person_desc = canonical or f"{body_label or _SHAPE_PROMPTS.get(body_shape, 'fashion model')}"
    tops = [_item_name_with_color(i) for i in ordered if i.category == "Tops" and i.type not in OUTERWEAR_TYPES]
    outer = [_item_name_with_color(i) for i in ordered if i.category == "Tops" and i.type in OUTERWEAR_TYPES]
    bottoms = [_item_name_with_color(i) for i in ordered if i.category == "Bottoms"]
    accs = [_item_name_with_color(i) for i in ordered if i.category == "Accessories"]
    shoes = [_item_name_with_color(i) for i in ordered if i.category == "Footwear"]

    upper_pieces = [*tops, *outer]
    upper_clause = f"{fit_txt} {' under '.join(upper_pieces)}" if upper_pieces else f"{fit_txt} tailored shirt"
    lower_clause = f"separate {', '.join(bottoms)} covering legs to ankles" if bottoms else "separate dark tailored trousers covering legs to ankles"
    shoe_clause = f"{', '.join(shoes)} on feet" if shoes else "clean casual shoes on feet"
    acc_clause = f", {', '.join(accs)}" if accs else ""

    prompt = (
        f"Wide-angle full-body studio fashion photograph of one solo {person_desc} "
        "standing alone from head down to shoes on a clean light-grey studio floor, "
        f"wearing a {upper_clause}, {lower_clause}, {shoe_clause}{acc_clause}, "
        f"{_PROMPT_END}"
    )
    feedback = _format_critique(
        f"Clean {fit.replace('-', ' ')} proportions tailored for {body_label or body_shape}, "
        "keeping each piece's exact color and cut balanced from top to footwear.",
        score=8.5,
        tags=[fit.replace("-", " ").title(), "Studio Match"],
    )
    return prompt, feedback


def _pil_to_jpeg_bytes(img: Image.Image, max_side: int, quality: int) -> bytes:
    buf = io.BytesIO()
    rgb = img.convert("RGB")
    rgb.thumbnail((max_side, max_side), Image.LANCZOS)
    rgb.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


async def _analyze_with_gemini(
    person: Optional[Image.Image],
    ordered: list[WardrobeItem],
    thumbs: list[Optional[Image.Image]],
    fit: Fit,
    body_shape: str,
    body_label: str,
    model_photo_url: str,
) -> tuple[str, str, Optional[str]]:
    """Inspect attached model & garment photos with `gemini-3.5-flash-lite` to craft a purely positive FLUX prompt."""
    canonical = _canonical_profile(model_photo_url)
    fallback_prompt, fallback_critique = _fallback_prompt_and_critique(
        ordered, fit, body_shape, body_label, canonical
    )
    if not gemini_ai.is_configured():
        return fallback_prompt, fallback_critique, "GEMINI_API_KEY not configured in backend/.env"

    try:
        from google.genai import errors, types

        client = gemini_ai._get_client()  # noqa: SLF001
        contents: list = []

        if person is not None:
            contents.append("MODEL / PERSON REFERENCE PHOTO (inspect exact appearance and likeness):")
            contents.append(types.Part.from_bytes(data=_pil_to_jpeg_bytes(person, 896, 85), mime_type="image/jpeg"))

        attached_lines: list[str] = []
        for idx, (item, thumb) in enumerate(zip(ordered, thumbs), start=1):
            slot_desc = _slot_label(item, fit)
            if thumb is not None:
                contents.append(f"GARMENT PHOTO {idx} ({slot_desc}):")
                contents.append(types.Part.from_bytes(data=_pil_to_jpeg_bytes(thumb, 512, 82), mime_type="image/jpeg"))
                attached_lines.append(f"{idx}. [Photo attached] {slot_desc}")
            else:
                attached_lines.append(f"{idx}. [No photo] {slot_desc}")

        has_bottom = any(it.category == "Bottoms" for it in ordered)
        bottom_note = (
            ""
            if has_bottom
            else "- Include separate opaque charcoal tailored trousers covering legs to ankles as the lower-body garment.\n"
        )
        identity_clause = (
            f"MODEL PROFILE (from model photo): {canonical} ({body_label})."
            if canonical
            else (
                "USER PHOTO LIKENESS: Inspect the attached person photo closely for exact apparent age, "
                "gender ('woman' or 'man'), hairstyle/color, skin tone, and body build."
            )
        )

        contents.append(
            "Visually inspect the attached person photo and EVERY attached garment photo above.\n"
            f"{identity_clause}\n"
            f"SELECTED OUTFIT PIECES (fit={_FIT_LABELS.get(fit, fit)}, body={body_label or _SHAPE_PROMPTS.get(body_shape, 'balanced')}):\n"
            + "\n".join(attached_lines)
            + "\n\nReturn strict JSON with `score` (0.0-10.0), `style_tags` (2-4 short tags), `stylist_feedback` "
            "(concise 1-2 sentences on harmony and fit for this body type), and `image_prompt` (45-65 words):\n"
            "RULES FOR `image_prompt`:\n"
            "1. PURELY POSITIVE VISUAL DESCRIPTIONS ONLY: NEVER write negative words like 'no', 'not', 'never', "
            "'without', 'avoid', or mention forbidden garments anywhere in `image_prompt`. Describe ONLY what IS worn.\n"
            "2. SINGLE SUBJECT START: Start `image_prompt` with: "
            "\"Wide-angle full-body studio fashion photograph of one solo [exact age, gender ('woman' or 'man'), hair, "
            "skin tone, and body type] standing alone from head down to shoes on a clean light-grey studio floor\"\n"
            "3. EXACT PIECE-BY-PIECE GARMENTS FROM PHOTOS:\n"
            "   - Upper body: exact top cut, neckline, sleeve length, fit, and color from photo (plus exact outerwear layer if selected).\n"
            "   - Lower body: explicitly describe the separate jeans, trousers, joggers, or skirt covering the legs down to the ankles in its exact photo color and cut.\n"
            "   - Footwear & accessories: exact shoes visible on feet at the bottom of the frame, plus exact watch, necklace, or tie.\n"
            f"{bottom_note}"
            "4. END `image_prompt` WITH: \"sharp natural realistic face, clear eyes, 85mm e-commerce lookbook photography.\""
        )

        model_name = config.GEMINI_MODEL or "gemini-3.5-flash-lite"
        cfg = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=_TryOnPromptSchema,
            temperature=0.2,
        )

        last_exc: Optional[Exception] = None
        for attempt in range(2):
            try:
                resp = await client.aio.models.generate_content(model=model_name, contents=contents, config=cfg)
                parsed = (
                    resp.parsed
                    if isinstance(resp.parsed, _TryOnPromptSchema)
                    else _TryOnPromptSchema.model_validate_json(resp.text or "{}")
                )
                prompt_text = _sanitize_positive_prompt(parsed.image_prompt, fallback_prompt)
                critique_text = _format_critique(parsed.stylist_feedback, parsed.score, parsed.style_tags)
                return prompt_text, critique_text, None
            except errors.APIError as exc:
                last_exc = exc
                code = getattr(exc, "code", None)
                if code in (500, 503) and attempt == 0:
                    await asyncio.sleep(1.0)
                    continue
                logger.exception("Gemini %s analysis failed (HTTP %s)", model_name, code)
                break
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                logger.exception("Gemini %s analysis failed", model_name)
                break

        reason = f"{model_name}: {_short_err(last_exc)}" if last_exc else f"{model_name}: no prompt generated"
        gemini_ai._set_error(reason)  # noqa: SLF001
        return fallback_prompt, fallback_critique, reason
    except Exception as exc:  # noqa: BLE001
        logger.exception("Gemini try-on analysis setup failed")
        reason = f"gemini-3.5-flash-lite: {_short_err(exc)}"
        gemini_ai._set_error(reason)  # noqa: SLF001
        return fallback_prompt, fallback_critique, reason


async def _render_pollinations_data_url(prompt_text: str) -> tuple[Optional[str], Optional[str]]:
    """Fetch 576x1024 full-body studio try-on via `model=flux` ONLY (40s timeout, no turbo fallback)."""
    compact = " ".join(prompt_text.split())
    encoded = urllib.parse.quote(compact, safe="")
    url = f"https://image.pollinations.ai/prompt/{encoded}?width=576&height=1024&nologo=true&enhance=false&model=flux"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) WardrobeAI/1.0",
        "Accept": "image/*",
    }

    try:
        async with httpx.AsyncClient(timeout=40.0, follow_redirects=True, headers=headers) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            if not resp.content or len(resp.content) > _MAX_IMAGE_BYTES:
                raise ValueError(f"Unexpected response size ({len(resp.content)} bytes)")
            data_url = await asyncio.to_thread(_to_data_url, resp.content)
            return data_url, None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Pollinations flux failed (40s timeout): %s", exc)
        return None, f"Pollinations flux: {_short_err(exc)}"


async def render_tryon(
    items: list[WardrobeItem],
    fit: Fit = "regular",
    body_shape: str = "hourglass",
    body_label: str = "",
    height_cm: float = 168.0,  # kept for backwards compatibility
    waist_in: float = 28.0,    # kept for backwards compatibility
    model_photo_url: str = "",
    photo: Optional[Image.Image] = None,
) -> TryOnResult:
    del height_cm, waist_in
    reasons: list[str] = []
    try:
        ordered = _ordered_items(items)
        person = await load_person_image(photo, model_photo_url)
        thumbs = await _fetch_all(ordered)

        # 1. Inspect attached model/user photo + every garment photo with gemini-3.5-flash-lite.
        prompt_text, stylist_critique, gemini_reason = await _analyze_with_gemini(
            person, ordered, thumbs, fit, body_shape, body_label, model_photo_url
        )
        if gemini_reason:
            reasons.append(gemini_reason)

        # 2. Fetch 576x1024 full-body studio look using model=flux ONLY (40s timeout).
        data_url, pol_reason = await _render_pollinations_data_url(prompt_text)
        if data_url:
            return TryOnResult(
                image_url=data_url,
                method="pollinations",
                message="Studio try-on rendered cleanly.",
                stylist_critique=stylist_critique,
                debug_reason=" | ".join(reasons) if reasons else None,
            )
        if pol_reason:
            reasons.append(pol_reason)

        # 3. Graceful lookbook fallback to the real model portrait + selected garment cards.
        return TryOnResult(
            image_url=None,
            method="local",
            message="Virtual try-on image service timed out — showing selected model and garments.",
            stylist_critique=stylist_critique,
            debug_reason=" | ".join(reasons) if reasons else "Try-on rendering unavailable",
        )
    except Exception as exc:  # noqa: BLE001
        logger.exception("Unhandled error inside render_tryon")
        err = _short_err(exc)
        gemini_ai._set_error(err)  # noqa: SLF001
        reasons.append(err)
        return TryOnResult(
            image_url=None,
            method="local",
            message="Virtual try-on generation failed — showing selected model and garments.",
            stylist_critique=None,
            debug_reason=" | ".join(reasons),
        )
