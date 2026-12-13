"""Pillow helpers for uploaded photos: validation, normalisation, storage and cropping."""
from __future__ import annotations

import io
import uuid
from pathlib import Path
from typing import Optional

from PIL import Image, ImageOps, UnidentifiedImageError

import config

# Guard against decompression bombs (Pillow warns at ~89 MP; we refuse far earlier).
Image.MAX_IMAGE_PIXELS = 60_000_000


def load_upload(raw: bytes) -> Image.Image:
    """Validate raw upload bytes and return a normalised RGB image (max width 1024).

    Raises ValueError with a user-friendly message on empty, oversized or non-image data.
    """
    if not raw:
        raise ValueError("The uploaded file is empty.")
    if len(raw) > config.MAX_UPLOAD_BYTES:
        mb = config.MAX_UPLOAD_BYTES // (1024 * 1024)
        raise ValueError(f"Image is too large. Please upload a file under {mb} MB.")
    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ValueError("That file doesn't look like a valid image. Please upload a JPG, PNG or WebP photo.")

    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, (255, 255, 255))
        canvas.paste(rgba, mask=rgba.getchannel("A"))
        img = canvas
    else:
        img = img.convert("RGB")

    if img.width > config.MAX_IMAGE_WIDTH:
        height = max(1, round(img.height * config.MAX_IMAGE_WIDTH / img.width))
        img = img.resize((config.MAX_IMAGE_WIDTH, height), Image.LANCZOS)
    return img


def save_image(img: Image.Image, prefix: str = "img") -> str:
    """Save as JPEG (q=88) in UPLOAD_DIR under a unique name; return its `/uploads/...` path."""
    safe = "".join(c for c in prefix if c.isalnum() or c in "-_") or "img"
    name = f"{safe}-{uuid.uuid4().hex[:12]}.jpg"
    img.convert("RGB").save(config.UPLOAD_DIR / name, "JPEG", quality=88, optimize=True)
    return f"/uploads/{name}"


def crop_bbox(img: Image.Image, bbox: list[float], pad: float = 0.06) -> Image.Image:
    """Crop a normalised [x, y, w, h] box (plus `pad` of the box size per side), clamped to the image."""
    x, y, w, h = (float(v) for v in bbox[:4])
    x0 = max(0.0, x - w * pad)
    y0 = max(0.0, y - h * pad)
    x1 = min(1.0, x + w + w * pad)
    y1 = min(1.0, y + h + h * pad)
    left, top = int(x0 * img.width), int(y0 * img.height)
    right, bottom = int(round(x1 * img.width)), int(round(y1 * img.height))
    if right - left < 2 or bottom - top < 2:
        return img.copy()  # degenerate box: fall back to the whole image
    return img.crop((left, top, right, bottom))


def image_to_jpeg_bytes(img: Image.Image, quality: int = 88) -> bytes:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=quality)
    return buf.getvalue()


def open_stored(web_path: str) -> Optional[Image.Image]:
    """Open an image saved under `/uploads/...`; None if missing, invalid or outside UPLOAD_DIR."""
    if not web_path or not web_path.startswith("/uploads/"):
        return None
    path = (config.UPLOAD_DIR / web_path[len("/uploads/"):]).resolve()
    try:
        path.relative_to(Path(config.UPLOAD_DIR).resolve())
        with Image.open(path) as im:
            return ImageOps.exif_transpose(im).convert("RGB")
    except (ValueError, OSError, UnidentifiedImageError):
        return None
