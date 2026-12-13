"""Photorealistic AI Virtual Try-On service (free-tier compatible, identity & color locked).

Flow:
1. Locks each studio model preset (Aanya, Zara, Naina, Meera, Aarav, Kabir, Rohan) to its
   exact canonical appearance profile (age, ethnicity, hair, skin tone, body build). For
   user-uploaded photos, uses `gemini-3.5-flash-lite` vision to extract their exact hair,
   skin tone, facial features, and body proportions.
2. Formats selected garments with strict slot-by-slot color & cut separation so top,
   outerwear, bottom, footwear, and accessories never bleed colors or hallucinate props.
3. Calls `gemini-3.5-flash-lite` multimodally (model photo + garment photos) to refine the
   strict color-locked photography prompt and produce brief stylist feedback.
4. Fetches the studio image from Pollinations Flux (`https://image.pollinations.ai/prompt/...`
   with `User-Agent`, 45s timeout, retry) and returns it as a base64 JPEG data URL.
"""
from __future__ import annotations

import asyncio
import base64
import io
import logging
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
        "profile": (
            "22-year-old Indian woman, slim petite build, straight dark brown shoulder-length hair, "
            "fair-wheatish skin tone, front-facing natural calm expression"
        ),
    },
    "women-zara": {
        "name": "Zara",
        "body_label": "Pear-Shaped",
        "profile": (
            "24-year-old Indian woman, pear-shaped build with narrower shoulders and fuller wider hips, "
            "wavy black hair tied in a low ponytail, medium warm skin tone, front-facing natural expression"
        ),
    },
    "women-naina": {
        "name": "Naina",
        "body_label": "Curvy / Hourglass",
        "profile": (
            "25-year-old Indian woman, curvy hourglass figure with balanced bust and hips and defined waist, "
            "long glossy black hair, wheatish skin tone, front-facing natural expression"
        ),
    },
    "women-meera": {
        "name": "Meera",
        "body_label": "Chubby / Plus-Size",
        "profile": (
            "26-year-old Indian woman, chubby plus-size build with fuller arms, waist, and hips, "
            "soft dark brown layered hair, warm olive skin tone, front-facing natural expression"
        ),
    },
    "men-aarav": {
        "name": "Aarav",
        "body_label": "Slim",
        "profile": (
            "23-year-old Indian man, slim lean build, neat short black hair, "
            "wheatish skin tone, front-facing natural calm expression"
        ),
    },
    "men-kabir": {
        "name": "Kabir",
        "body_label": "Athletic",
        "profile": (
            "25-year-old Indian man, athletic broad-shouldered build with toned chest and tapered waist, "
            "short textured black hair, medium warm skin tone, front-facing natural expression"
        ),
    },
    "men-rohan": {
        "name": "Rohan",
        "body_label": "Broad / Heavy",
        "profile": (
            "27-year-old Indian man, heavy broad build with fuller chest and torso, "
            "neat short black hair and light stubble, warm tan skin tone, front-facing natural expression"
        ),
    },
}

_FIT_PROMPTS: dict[str, str] = {
    "fitted": "tailored fitted cut closely following the torso and shoulders",
    "regular": "classic regular fit with comfortable natural drape",
    "oversized": "relaxed oversized fit with dropped shoulders and loose fabric folds",
    "extra-oversized": "boxy extra-oversized fit with generous drop-shoulders and wide drape",
}

_SHAPE_PROMPTS: dict[str, str] = {
    "petite": "Slim / Petite build with compact proportions",
    "slim": "Slim lean build",
    "pear": "Pear-Shaped build with narrower shoulders and fuller hips",
    "athletic": "Athletic broad-shouldered build",
    "hourglass": "Curvy / Hourglass figure",
    "broad": "Chubby / Plus-Size / Heavy broad build with fuller torso and limbs",
}

_NEGATIVE_RULES = (
    "Keep the exact same person, face, hair, skin tone, and body shape. "
    "Realistic natural face and eyes, crisp studio fashion photography, plain light-grey seamless studio background. "
    "Do NOT change garment colors, do NOT bleed top colors into bottoms or shoes, "
    "do NOT add hats, beanies, sunglasses, or unrequested accessories."
)


class _TryOnPromptSchema(BaseModel):
    prompt: str
    stylist_critique: str


def _short_err(exc: Exception, limit: int = 180) -> str:
    msg = " ".join(str(exc).split())
    text = f"{type(exc).__name__}: {msg}" if msg else type(exc).__name__
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _canonical_profile(model_photo_url: str, body_shape: str, body_label: str) -> Optional[str]:
    clean = (model_photo_url or "").split("?", 1)[0].lower()
    for key, info in _CANONICAL_MODELS.items():
        if key in clean:
            return info["profile"]
    return None


def _slot_line(item: WardrobeItem, fit: Fit) -> str:
    """Build a strict color-locked description for one selected garment."""
    fit_txt = _FIT_PROMPTS.get(fit, _FIT_PROMPTS["regular"])
    t_low = item.type.lower()
    n_low = item.name.lower()
    c = item.color

    if item.category == "Tops" and item.type in OUTERWEAR_TYPES:
        return f"Outerwear: {c} {item.name} worn neatly over the top layer ({fit_txt}, strictly {c})"
    if item.category == "Tops":
        anti_color = "NOT white, " if c.lower() != "white" else ""
        cut_note = "full-length, NOT cropped, " if ("cami" in t_low or "shirt" in t_low or "tee" in t_low or "knit" in t_low) else ""
        return f"Top: {c} {item.name} ({cut_note}{fit_txt}, {anti_color}strictly {c})"
    if item.category == "Bottoms":
        anti_color = "NOT pink, NOT grey, " if c.lower() in ("white", "crisp white") else ""
        return f"Bottom: {c} {item.name} ({anti_color}color strictly {c} kept completely separate from top color)"
    if item.category == "Footwear":
        return f"Footwear: {c} {item.name} (strictly {c})"
    if "tie" in t_low or "tie" in n_low:
        return f"Tie: {c} {item.name} knotted neatly at collar (strictly {c})"
    if "watch" in t_low:
        return f"Wristwear: {c} {item.name} worn on left wrist (strictly {c})"
    if "necklace" in t_low:
        return f"Necklace: {c} {item.name} resting cleanly on collarbone (strictly {c})"
    return f"Accessory: {c} {item.name} (strictly {c})"


def _slot_breakdown(items: list[WardrobeItem], fit: Fit) -> str:
    # Order logically: Top -> Outerwear -> Bottom -> Accessories -> Footwear
    tops = [i for i in items if i.category == "Tops" and i.type not in OUTERWEAR_TYPES]
    outer = [i for i in items if i.category == "Tops" and i.type in OUTERWEAR_TYPES]
    bottoms = [i for i in items if i.category == "Bottoms"]
    accs = [i for i in items if i.category == "Accessories"]
    shoes = [i for i in items if i.category == "Footwear"]
    ordered = [*tops, *outer, *bottoms, *accs, *shoes]
    return "; ".join(_slot_line(it, fit) for it in ordered)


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


async def _fetch_image(client: httpx.AsyncClient, url: str) -> Optional[Image.Image]:
    if not url:
        return None
    try:
        if url.startswith("/uploads/") or url.startswith("uploads/"):
            rel = url.split("uploads/", 1)[1]
            return await asyncio.to_thread(_open_under, config.UPLOAD_DIR, rel)
        if url.startswith(("/items/", "/models/", "items/", "models/")):
            return await asyncio.to_thread(_open_under, _FRONTEND_PUBLIC, url)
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
    items: list[WardrobeItem],
    fit: Fit,
    body_shape: str,
    body_label: str,
    canonical: Optional[str],
) -> tuple[str, str]:
    person_desc = canonical or f"fashion model with a {body_label or _SHAPE_PROMPTS.get(body_shape, 'balanced build')}"
    slots = _slot_breakdown(items, fit)
    prompt = (
        f"Full-body photorealistic studio fashion photograph of {person_desc}, standing front-facing. "
        f"Wearing exact separate garments: {slots}. "
        f"{_NEGATIVE_RULES}"
    )
    critique = (
        f"Balanced {fit.replace('-', ' ')} outfit tailored for {body_label or body_shape}: "
        "each garment's hue and silhouette stay cleanly defined from top to footwear."
    )
    return prompt, critique


async def _analyze_with_gemini(
    person: Optional[Image.Image],
    items: list[WardrobeItem],
    thumbs: list[Optional[Image.Image]],
    fit: Fit,
    body_shape: str,
    body_label: str,
    model_photo_url: str,
) -> tuple[str, str, Optional[str]]:
    """Inspect model/user photo + garment photos with `gemini-3.5-flash-lite` for a color & identity-locked prompt."""
    canonical = _canonical_profile(model_photo_url, body_shape, body_label)
    fallback_prompt, fallback_critique = _fallback_prompt_and_critique(items, fit, body_shape, body_label, canonical)
    if not gemini_ai.is_configured():
        return fallback_prompt, fallback_critique, "GEMINI_API_KEY not configured in backend/.env"

    try:
        from google.genai import errors, types

        client = gemini_ai._get_client()  # noqa: SLF001
        contents: list = []

        if person is not None:
            p_buf = io.BytesIO()
            p_rgb = person.convert("RGB")
            p_rgb.thumbnail((960, 960), Image.LANCZOS)
            p_rgb.save(p_buf, format="JPEG", quality=85)
            contents.append(types.Part.from_bytes(data=p_buf.getvalue(), mime_type="image/jpeg"))

        for thumb in thumbs:
            if thumb is not None:
                tb = io.BytesIO()
                g = thumb.convert("RGB")
                g.thumbnail((512, 512), Image.LANCZOS)
                g.save(tb, format="JPEG", quality=82)
                contents.append(types.Part.from_bytes(data=tb.getvalue(), mime_type="image/jpeg"))

        slot_spec = _slot_breakdown(items, fit)
        identity_clause = (
            f"LOCKED STUDIO MODEL IDENTITY (MUST preserve verbatim): {canonical}."
            if canonical
            else (
                "USER PHOTO LIKENESS: Inspect Image 1 closely and extract the user's exact apparent gender, age, "
                "hairstyle/length/color, skin tone, facial features, and body build so the portrait keeps their exact likeness."
            )
        )

        contents.append(
            "You are crafting a strict, color-locked fashion photography generation prompt.\n"
            f"{identity_clause}\n"
            f"TARGET BODY LABEL: {body_label or _SHAPE_PROMPTS.get(body_shape, 'balanced build')}.\n"
            f"EXACT SLOT-BY-SLOT OUTFIT (keep every piece's color strictly isolated — NEVER blend colors across slots):\n{slot_spec}\n\n"
            f"MANDATORY VISUAL CONSTRAINTS: {_NEGATIVE_RULES}\n\n"
            "Return JSON with exactly two fields:\n"
            "1. `prompt`: A single-paragraph photorealistic full-body fashion studio prompt (85-130 words, <=820 characters, "
            "no line breaks or quotes) that explicitly states: (a) the exact person's identity, hair, skin tone, and body shape; "
            "(b) each selected garment slot with its exact color and cut separately so top and bottom colors never bleed; "
            "and (c) plain light-grey seamless studio background, natural face and eyes, zero hats/beanies/sunglasses/unrequested accessories.\n"
            "2. `stylist_critique`: Concise 1-2 sentence styling feedback on color harmony and proportion for this body type."
        )

        model_name = config.GEMINI_MODEL or "gemini-3.5-flash-lite"
        cfg = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=_TryOnPromptSchema,
            temperature=0.25,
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
                raw_prompt = " ".join((parsed.prompt or "").split()).strip()
                if not raw_prompt:
                    prompt_text = fallback_prompt
                else:
                    # Ensure negative guardrails are always appended within URL budget.
                    tail = " Plain light-grey studio background, realistic natural face, keep exact garment colors, no hats or unrequested accessories."
                    prompt_text = (raw_prompt[:690].rstrip(" ,.") + "." + tail)[:850]
                critique_text = " ".join((parsed.stylist_critique or "").split()).strip() or fallback_critique
                return prompt_text, critique_text, None
            except errors.APIError as exc:
                last_exc = exc
                code = getattr(exc, "code", None)
                if code in (500, 503) and attempt == 0:
                    await asyncio.sleep(1.2)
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
    """Fetch a photorealistic image from Pollinations (45s timeout + retry + model=flux->default fallback)."""
    compact = " ".join(prompt_text.split())[:850]
    encoded = urllib.parse.quote(compact, safe="")
    urls = [
        f"https://image.pollinations.ai/prompt/{encoded}?width=768&height=1024&nologo=true&model=flux",
        f"https://image.pollinations.ai/prompt/{encoded}?width=768&height=1024&nologo=true",
    ]
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) WardrobeAI/1.0",
        "Accept": "image/*",
    }

    last_exc: Optional[Exception] = None
    async with httpx.AsyncClient(timeout=45.0, follow_redirects=True, headers=headers) as client:
        for url in urls:
            for attempt in range(2):
                try:
                    resp = await client.get(url)
                    if resp.status_code == 402:
                        raise httpx.HTTPStatusError(
                            "402 Payment Required on flux tier", request=resp.request, response=resp
                        )
                    resp.raise_for_status()
                    if not resp.content or len(resp.content) > _MAX_IMAGE_BYTES:
                        raise ValueError(f"Unexpected response size ({len(resp.content)} bytes)")
                    data_url = await asyncio.to_thread(_to_data_url, resp.content)
                    return data_url, None
                except httpx.HTTPStatusError as exc:
                    last_exc = exc
                    logger.warning("Pollinations HTTP %s: %s", exc.response.status_code, exc)
                    if exc.response.status_code == 402:
                        break  # immediately fall back to default URL without model=flux
                    if attempt == 0:
                        await asyncio.sleep(1.5)
                except Exception as exc:  # noqa: BLE001
                    last_exc = exc
                    logger.warning("Pollinations attempt %d failed: %s", attempt + 1, exc)
                    if attempt == 0:
                        await asyncio.sleep(1.5)

    if last_exc:
        logger.exception("Pollinations try-on image generation failed after retries", exc_info=last_exc)
        return None, f"Pollinations: {_short_err(last_exc)}"
    return None, "Pollinations: unknown error"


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
        person = await load_person_image(photo, model_photo_url)
        thumbs = await _fetch_all(items)

        # 1. Analyze selected model/user photo + garment photos with gemini-3.5-flash-lite.
        prompt_text, stylist_critique, gemini_reason = await _analyze_with_gemini(
            person, items, thumbs, fit, body_shape, body_label, model_photo_url
        )
        if gemini_reason:
            reasons.append(gemini_reason)

        # 2. Generate photorealistic image via Pollinations Flux and return as base64 data URL.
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

        # 3. Graceful lookbook fallback if image fetch fails after retries.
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
