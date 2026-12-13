"""Virtual look preview.

Two render paths:
1. Gemini image model (only when the user supplied a personal photo and a key is configured).
2. A polished local Pillow composite: an editorial "look preview" card with a mannequin shaped by the
   body parameters, color-blocked with the selected garments, plus a column of garment thumbnails.

Never raises: any failure degrades to a `TryOnResult(method="local")` with a friendly message.
"""
from __future__ import annotations

import asyncio
import io
import logging
import uuid
from pathlib import Path
from typing import Optional

import httpx
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

import config
from models import OUTERWEAR_TYPES, BodyParams, TryOnResult, WardrobeItem
from services import gemini_ai
from services.similarity import hex_to_rgb

logger = logging.getLogger(__name__)

W, H = 900, 1200
SS = 2  # supersampling factor for the mannequin layer
BG = (250, 250, 250)
INK = (17, 24, 39)
MUTED = (107, 114, 128)
LINE = (229, 231, 235)
_OUTER = {t.lower() for t in OUTERWEAR_TYPES}
_MAX_IMAGE_BYTES = 8 * 1024 * 1024

# (shoulder, waist, hip) widths in head-heights for each body shape preset.
_SHAPES = {
    "rectangle": (1.95, 1.62, 1.82),
    "inverted-triangle": (2.3, 1.55, 1.66),
    "pear": (1.74, 1.46, 2.12),
    "hourglass": (1.95, 1.28, 2.02),
}


# --------------------------------------------------------------------------- fonts
_FONT_CACHE: dict[tuple[str, int], ImageFont.ImageFont] = {}
_FONT_FILES = {
    "sans": ["DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "Arial.ttf", "LiberationSans-Regular.ttf"],
    "bold": ["DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "Arial Bold.ttf", "LiberationSans-Bold.ttf"],
    "serif": ["DejaVuSerif.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "LiberationSerif-Regular.ttf", "Georgia.ttf"],
}


def _font(kind: str, size: int) -> ImageFont.ImageFont:
    key = (kind, size)
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]
    font: Optional[ImageFont.ImageFont] = None
    for name in _FONT_FILES.get(kind, []):
        try:
            font = ImageFont.truetype(name, size)
            break
        except OSError:
            continue
    if font is None:
        try:
            font = ImageFont.load_default(size)
        except TypeError:  # very old Pillow
            font = ImageFont.load_default()
    _FONT_CACHE[key] = font
    return font


def _text_w(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont) -> float:
    return draw.textlength(text, font=font)


def _wrap(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_w: float, max_lines: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if _text_w(draw, trial, font) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        last = lines[-1]
        while last and _text_w(draw, last + "…", font) > max_w:
            last = last[:-1]
        lines[-1] = last.rstrip() + "…"
    return lines


# --------------------------------------------------------------------------- color helpers
def _rgb(hex_color: str) -> tuple[int, int, int]:
    return hex_to_rgb(hex_color)


def _shade(rgb: tuple[int, int, int], factor: float) -> tuple[int, int, int]:
    if factor >= 0:
        return tuple(int(c + (255 - c) * factor) for c in rgb)  # type: ignore[return-value]
    return tuple(int(c * (1 + factor)) for c in rgb)  # type: ignore[return-value]


def _lum(rgb: tuple[int, int, int]) -> float:
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255


# --------------------------------------------------------------------------- image fetching
def _open_local(web_path: str) -> Optional[Image.Image]:
    try:
        root = config.UPLOAD_DIR.resolve()
        target = (root / Path(web_path.split("?", 1)[0]).name).resolve()
        if root not in target.parents or not target.is_file():
            return None
        with Image.open(target) as im:
            return ImageOps.exif_transpose(im).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        logger.debug("local image open failed for %s: %s", web_path, exc)
        return None


async def _fetch_image(client: httpx.AsyncClient, url: str) -> Optional[Image.Image]:
    if not url:
        return None
    try:
        if url.startswith("/uploads/") or url.startswith("uploads/"):
            return await asyncio.to_thread(_open_local, url)
        if url.startswith(("http://", "https://")):
            resp = await client.get(url)
            resp.raise_for_status()
            if len(resp.content) > _MAX_IMAGE_BYTES:
                return None
            with Image.open(io.BytesIO(resp.content)) as im:
                return ImageOps.exif_transpose(im).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        logger.info("Skipping garment image %s: %s", url[:80], exc)
    return None


async def _fetch_all(items: list[WardrobeItem]) -> list[Optional[Image.Image]]:
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers={"User-Agent": "WardrobeAI/1.0"}) as client:
        return list(await asyncio.gather(*(_fetch_image(client, it.image_url) for it in items)))


def _save(img: Image.Image) -> str:
    name = f"tryon-{uuid.uuid4().hex[:12]}.jpg"
    img.convert("RGB").save(config.UPLOAD_DIR / name, format="JPEG", quality=92, optimize=True)
    return f"/uploads/{name}"


# --------------------------------------------------------------------------- mannequin drawing
class _Figure:
    """Geometry of the mannequin in base (non-supersampled) coordinates."""

    def __init__(self, body: BodyParams, panel: tuple[int, int, int, int]):
        px0, py0, px1, py1 = panel
        self.cx = (px0 + px1) / 2
        hs = (max(150.0, min(195.0, body.height_cm)) - 150) / 45
        avail = (py1 - py0) - 120
        self.fig_h = avail * (0.84 + 0.16 * hs)
        self.ground = py1 - 48
        self.top = self.ground - self.fig_h
        self.h = self.fig_h / 8.0  # head height
        sh, wa, hp = _SHAPES.get(body.shape, _SHAPES["rectangle"])
        waist_factor = 0.75 + (max(24.0, min(42.0, body.waist_in)) - 24) / 18 * 0.55
        self.sh, self.wa, self.hp = sh * self.h, wa * self.h * waist_factor, hp * self.h * (0.96 + 0.04 * waist_factor)
        self.skin = _rgb(body.skin_tone if body.skin_tone.startswith("#") and len(body.skin_tone) == 7 else "#C68E6A")

    def y(self, u: float) -> float:
        return self.top + u * self.h

    def arm_points(self, side: int) -> list[tuple[float, float]]:
        s = side
        return [
            (self.cx + s * (self.sh / 2 - 0.12 * self.h), self.y(1.68)),
            (self.cx + s * (self.sh / 2 + 0.16 * self.h), self.y(3.0)),
            (self.cx + s * (self.sh / 2 + 0.3 * self.h), self.y(4.3)),
        ]

    def leg_points(self, side: int) -> list[tuple[float, float]]:
        s = side
        return [
            (self.cx + s * self.hp * 0.24, self.y(4.15)),
            (self.cx + s * self.hp * 0.215, self.y(5.95)),
            (self.cx + s * self.hp * 0.19, self.y(7.62)),
        ]


def _spline(points: list[tuple[float, float]], per: int = 8) -> list[tuple[float, float]]:
    """Catmull-Rom spline through points."""
    if len(points) < 3:
        return points
    pts = [points[0]] + points + [points[-1]]
    out: list[tuple[float, float]] = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append((
                0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
            ))
    out.append(points[-1])
    return out


class _Canvas:
    """Thin supersampling wrapper: callers use base coordinates."""

    def __init__(self, size: tuple[int, int]):
        self.img = Image.new("RGBA", (size[0] * SS, size[1] * SS), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def poly(self, pts: list[tuple[float, float]], fill: tuple[int, int, int], outline: bool = True) -> None:
        sp = [(x * SS, y * SS) for x, y in pts]
        self.d.polygon(sp, fill=fill + (255,))
        if outline:
            ol = _shade(fill, -0.22) + (255,)
            self.d.line(sp + [sp[0]], fill=ol, width=SS * 1, joint="curve")

    def circle(self, c: tuple[float, float], r: float, fill: tuple[int, int, int]) -> None:
        x, y = c
        self.d.ellipse(((x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS), fill=fill + (255,))

    def ellipse(self, box: tuple[float, float, float, float], fill: tuple[int, int, int], outline: Optional[tuple[int, int, int]] = None) -> None:
        self.d.ellipse(tuple(v * SS for v in box), fill=fill + (255,), outline=(outline + (255,)) if outline else None, width=SS)

    def line(self, pts: list[tuple[float, float]], fill: tuple[int, int, int], width: float) -> None:
        self.d.line([(x * SS, y * SS) for x, y in pts], fill=fill + (255,), width=max(1, int(width * SS)), joint="curve")

    def rrect(self, box: tuple[float, float, float, float], r: float, fill: tuple[int, int, int], outline: bool = True) -> None:
        self.d.rounded_rectangle(tuple(v * SS for v in box), radius=r * SS, fill=fill + (255,), outline=(_shade(fill, -0.22) + (255,)) if outline else None, width=SS)

    def limb(self, pts: list[tuple[float, float]], widths: list[float], fill: tuple[int, int, int], outline: bool = False) -> None:
        """Tapered limb along a polyline with rounded joints."""
        for i in range(len(pts) - 1):
            (x0, y0), (x1, y1) = pts[i], pts[i + 1]
            dx, dy = x1 - x0, y1 - y0
            ln = (dx * dx + dy * dy) ** 0.5 or 1.0
            nx, ny = -dy / ln, dx / ln
            w0, w1 = widths[i] / 2, widths[i + 1] / 2
            quad = [(x0 + nx * w0, y0 + ny * w0), (x1 + nx * w1, y1 + ny * w1), (x1 - nx * w1, y1 - ny * w1), (x0 - nx * w0, y0 - ny * w0)]
            self.d.polygon([(x * SS, y * SS) for x, y in quad], fill=fill + (255,))
        for (x, y), w in zip(pts, widths):
            self.circle((x, y), w / 2, fill)


def _torso_outline(f: _Figure, ease: float, hem_u: float, neck_half: float) -> list[tuple[float, float]]:
    """Closed polygon for a garment covering shoulders to hem (offsets in px, rows in head units)."""
    sh, wa, hp = f.sh * ease, f.wa * ease, f.hp * ease
    left = [
        (-neck_half * f.h, 1.14),
        (-(neck_half + 0.04) * f.h, 1.3),
        (-sh * 0.36, 1.45),
        (-sh * 0.5, 1.66),
        (-sh * 0.46, 2.35),
        (-wa * 0.5, 3.05),
        (-hp * 0.5, 3.85),
        (-hp * 0.5, hem_u),
    ]
    pts_l = _spline([(f.cx + dx, f.y(u)) for dx, u in left], 6)
    pts_r = [(2 * f.cx - x, y) for x, y in reversed(pts_l)]
    return pts_l + pts_r


def _draw_mannequin(canvas: _Canvas, f: _Figure, items: list[WardrobeItem]) -> None:
    skin = f.skin
    skin_dark = _shade(skin, -0.1)
    h, cx = f.h, f.cx

    top_items = [i for i in items if i.category == "Tops"]
    outers = [i for i in top_items if i.type.lower() in _OUTER]
    inners = [i for i in top_items if i.type.lower() not in _OUTER]
    inner = inners[0] if inners else None
    outer = outers[0] if outers else None
    bottom = next((i for i in items if i.category == "Bottoms"), None)
    shoes = next((i for i in items if i.category == "Footwear"), None)
    accs = [i for i in items if i.category == "Accessories"]

    def acc_of(*types: str) -> Optional[WardrobeItem]:
        return next((a for a in accs if a.type.lower() in types), None)

    backpack = acc_of("bag", "backpack")
    # backpack body sits behind the torso
    if backpack is not None and backpack.name.lower().find("tote") < 0:
        c = _rgb(backpack.color_hex)
        canvas.rrect((cx - f.sh * 0.55, f.y(1.75), cx + f.sh * 0.55, f.y(3.9)), 0.28 * h, _shade(c, -0.08))

    # ---- base body
    for s in (-1, 1):
        canvas.limb(f.leg_points(s), [f.hp * 0.44, f.hp * 0.3, f.hp * 0.2], skin)
    torso = _torso_outline(f, 1.0, 4.05, 0.3)
    canvas.poly(torso, skin, outline=False)
    canvas.rrect((cx - 0.17 * h, f.y(0.85), cx + 0.17 * h, f.y(1.35)), 0.08 * h, skin_dark, outline=False)
    for s in (-1, 1):
        canvas.limb(f.arm_points(s), [0.44 * h, 0.34 * h, 0.26 * h], skin)
    canvas.ellipse((cx - 0.34 * h, f.y(0.0), cx + 0.34 * h, f.y(1.0)), skin)

    # ---- bottoms
    if bottom is not None:
        c = _rgb(bottom.color_hex)
        t = bottom.type.lower()
        short = t == "shorts"
        taper = 0.86 if t in ("joggers",) else (1.12 if "cargo" in t else 1.0)
        waist_pts = [(cx - f.wa * 0.46, f.y(3.1)), (cx + f.wa * 0.46, f.y(3.1)), (cx + f.hp * 0.5, f.y(3.95)), (cx + f.hp * 0.1, f.y(4.45)), (cx - f.hp * 0.1, f.y(4.45)), (cx - f.hp * 0.5, f.y(3.95))]
        for s in (-1, 1):
            pts = f.leg_points(s)
            end_u = 5.7 if short else 7.5
            end_pt = (pts[1][0] + (pts[2][0] - pts[1][0]) * ((end_u - 5.95) / 1.67), f.y(end_u)) if not short else (pts[1][0], f.y(end_u))
            seq = [pts[0], pts[1], end_pt] if not short else [pts[0], (pts[0][0] + (pts[1][0] - pts[0][0]) * 0.8, f.y(5.2)), end_pt]
            w0 = f.hp * 0.5 * taper
            w1 = f.hp * 0.37 * taper
            w2 = f.hp * (0.34 if short else 0.26) * (0.8 if t in ("joggers",) else 1.0) * (1.0 if short else taper)
            canvas.limb(seq, [w0, w1, w2][: len(seq)], c)
        canvas.poly(waist_pts, c)
        canvas.line([(cx, f.y(3.98)), (cx, f.y(4.45))], _shade(c, -0.28), 1.2)

    # ---- footwear
    if shoes is not None:
        c = _rgb(shoes.color_hex)
        boots = shoes.type.lower() == "boots"
        sole = _shade(c, -0.45) if _lum(c) > 0.2 else (235, 235, 232)
        for s in (-1, 1):
            ax = f.leg_points(s)[2][0]
            top_y = f.y(7.15 if boots else 7.5)
            toe = ax + s * 0.5 * h
            back, front = ax - s * 0.2 * h, ax + s * 0.2 * h
            canvas.poly([(back, top_y), (front, top_y), (front + s * 0.02 * h, f.y(7.72)), (toe, f.y(7.82)), (toe + s * 0.06 * h, f.y(7.97)), (back - s * 0.02 * h, f.y(7.97))], c)
            x_lo, x_hi = sorted((back - s * 0.04 * h, toe + s * 0.1 * h))
            canvas.rrect((x_lo, f.y(7.93), x_hi, f.y(8.04)), 0.05 * h, sole, outline=True)

    # ---- tops
    def draw_sleeves(item: WardrobeItem, color: tuple[int, int, int], long_sleeve: bool, scale: float) -> None:
        for s in (-1, 1):
            a = f.arm_points(s)
            pts = [a[0], a[1]] if not long_sleeve else [a[0], a[1], (a[2][0], a[2][1] - 0.08 * h)]
            if not long_sleeve:
                pts = [a[0], (a[0][0] + (a[1][0] - a[0][0]) * 0.55, a[0][1] + (a[1][1] - a[0][1]) * 0.55)]
            widths = [0.5 * h * scale, 0.44 * h * scale, 0.36 * h * scale]
            canvas.limb(pts, widths[: len(pts)] if long_sleeve else [0.52 * h * scale, 0.5 * h * scale], color)

    def draw_top(item: WardrobeItem, ease: float, hem_u: float, open_front: Optional[tuple[int, int, int]] = None) -> None:
        c = _rgb(item.color_hex)
        t = item.type.lower()
        long_sleeve = t not in ("t-shirt", "polo", "tee")
        draw_sleeves(item, c, long_sleeve, ease)
        body = _torso_outline(f, ease, hem_u, 0.3)
        canvas.poly(body, c)
        # neckline / collar details
        light, dark = _shade(c, 0.25), _shade(c, -0.25)
        if open_front is not None:
            canvas.poly([(cx - 0.17 * h, f.y(1.3)), (cx + 0.17 * h, f.y(1.3)), (cx + 0.14 * h, f.y(hem_u)), (cx - 0.14 * h, f.y(hem_u))], open_front)
            canvas.line([(cx - 0.3 * h, f.y(1.2)), (cx - 0.15 * h, f.y(2.4)), (cx - 0.14 * h, f.y(hem_u))], dark, 1.0)
            canvas.line([(cx + 0.3 * h, f.y(1.2)), (cx + 0.15 * h, f.y(2.4)), (cx + 0.14 * h, f.y(hem_u))], dark, 1.0)
        elif t in ("shirt", "polo", "overshirt"):
            canvas.poly([(cx - 0.3 * h, f.y(1.14)), (cx, f.y(1.62)), (cx - 0.06 * h, f.y(1.12))], light)
            canvas.poly([(cx + 0.3 * h, f.y(1.14)), (cx, f.y(1.62)), (cx + 0.06 * h, f.y(1.12))], light)
            canvas.line([(cx, f.y(1.62)), (cx, f.y(hem_u))], dark, 1.1)
        elif t in ("hoodie",):
            canvas.ellipse((cx - 0.42 * h, f.y(1.05), cx + 0.42 * h, f.y(1.6)), _shade(c, -0.12), outline=dark)
            canvas.rrect((cx - f.hp * 0.32, f.y(3.2), cx + f.hp * 0.32, f.y(3.75)), 0.1 * h, _shade(c, -0.08))
        else:
            canvas.d.arc(((cx - 0.3 * h) * SS, f.y(0.95) * SS, (cx + 0.3 * h) * SS, f.y(1.55) * SS), 10, 170, fill=dark + (255,), width=2 * SS)

    inner_color = _rgb(inner.color_hex) if inner else (240, 240, 240)
    if inner is not None:
        draw_top(inner, 1.06, 3.92 if inner.type.lower() in ("t-shirt", "polo") else 4.0)
    if backpack is not None:
        c = _rgb(backpack.color_hex)
        for s in (-1, 1):
            canvas.line([(cx + s * 0.3 * h, f.y(1.4)), (cx + s * f.sh * 0.3, f.y(2.4)), (cx + s * f.sh * 0.34, f.y(3.4))], _shade(c, -0.05), 0.11 * h)
    if outer is not None:
        t = outer.type.lower()
        opens = t in ("jacket", "blazer", "overshirt")
        if opens and inner is None:
            inner_color = _shade(skin, 0.0)
        draw_top(outer, 1.14, 4.15 if t in ("jacket", "blazer") else 4.05, open_front=inner_color if opens else None)

    # ---- accessories
    belt = acc_of("belt")
    if belt is not None:
        c = _rgb(belt.color_hex)
        canvas.rrect((cx - f.wa * 0.54, f.y(3.06), cx + f.wa * 0.54, f.y(3.22)), 0.03 * h, c)
        canvas.rrect((cx - 0.07 * h, f.y(3.04), cx + 0.07 * h, f.y(3.24)), 0.02 * h, (201, 162, 74))
    watch = acc_of("watch")
    # hands (drawn after sleeves so cuffs overlap skin)
    for s in (-1, 1):
        a = f.arm_points(s)[2]
        canvas.limb([(a[0], a[1] - 0.15 * h), (a[0] + s * 0.02 * h, a[1] + 0.35 * h)], [0.27 * h, 0.22 * h], skin)
    if watch is not None:
        a = f.arm_points(-1)[2]
        c = _rgb(watch.color_hex)
        canvas.rrect((a[0] - 0.17 * h, a[1] - 0.2 * h, a[0] + 0.17 * h, a[1] - 0.02 * h), 0.04 * h, _shade(c, -0.35))
        canvas.circle((a[0], a[1] - 0.11 * h), 0.1 * h, c)
    shades = acc_of("sunglasses", "glasses")
    if shades is not None:
        c = _rgb(shades.color_hex)
        dark_lens = _shade(c, -0.55) if _lum(c) > 0.3 else c
        for s in (-1, 1):
            canvas.rrect((cx + s * 0.04 * h - (0 if s > 0 else 0.26 * h), f.y(0.38), cx + s * 0.04 * h + (0.26 * h if s > 0 else 0), f.y(0.58)), 0.07 * h, dark_lens)
        canvas.line([(cx - 0.04 * h, f.y(0.43)), (cx + 0.04 * h, f.y(0.43))], c, 1.6)
        canvas.line([(cx - 0.3 * h, f.y(0.43)), (cx - 0.37 * h, f.y(0.4))], c, 1.4)
        canvas.line([(cx + 0.3 * h, f.y(0.43)), (cx + 0.37 * h, f.y(0.4))], c, 1.4)
    cap = acc_of("cap", "hat")
    if cap is not None:
        c = _rgb(cap.color_hex)
        canvas.d.pieslice(((cx - 0.4 * h) * SS, f.y(-0.12) * SS, (cx + 0.4 * h) * SS, f.y(0.62) * SS), 180, 360, fill=c + (255,))
        canvas.rrect((cx - 0.1 * h, f.y(0.3), cx + 0.55 * h, f.y(0.4)), 0.04 * h, _shade(c, -0.12))


def _gradient_shade(size: tuple[int, int]) -> Image.Image:
    """Horizontal L-mode gradient: dark edges, light centre (used to add volume to flat color blocks)."""
    w, hgt = size
    row = Image.new("L", (w, 1))
    row.putdata([int(max(0.0, abs((x / max(1, w - 1)) - 0.5) * 2) ** 2.2 * 70) for x in range(w)])
    return row.resize((w, hgt), Image.BILINEAR)


def _render_mannequin_panel(items: list[WardrobeItem], body: BodyParams, panel: tuple[int, int, int, int]) -> Image.Image:
    px0, py0, px1, py1 = panel
    pw, ph = px1 - px0, py1 - py0
    figure = _Figure(body, panel)
    canvas = _Canvas((W, H))
    _draw_mannequin(canvas, figure, items)
    fig = canvas.img.resize((W, H), Image.LANCZOS)

    # volume: darken near the vertical edges of the figure
    fx0 = int(figure.cx - figure.sh * 1.0)
    fw = int(figure.sh * 2.0)
    shade_mask = Image.new("L", (W, H), 0)
    shade_mask.paste(_gradient_shade((fw, H)), (fx0, 0))
    alpha = fig.getchannel("A")
    dark = Image.new("RGBA", (W, H), (20, 24, 40, 255))
    dark.putalpha(ImageChops.multiply(shade_mask, alpha))
    fig = Image.alpha_composite(fig, dark)

    panel_img = Image.new("RGBA", (pw, ph), (255, 255, 255, 255))
    pd = ImageDraw.Draw(panel_img)
    for yy in range(ph):  # soft vertical gradient: white to cool light grey
        t = yy / ph
        pd.line([(0, yy), (pw, yy)], fill=(int(255 - 12 * t), int(255 - 11 * t), int(255 - 8 * t), 255))
    # ground shadow
    sh_layer = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh_layer)
    gy = figure.ground - py0
    sd.ellipse((pw / 2 - figure.hp * 1.5, gy - 12, pw / 2 + figure.hp * 1.5, gy + 18), fill=(17, 24, 39, 70))
    sh_layer = sh_layer.filter(ImageFilter.GaussianBlur(11))
    panel_img = Image.alpha_composite(panel_img, sh_layer)
    panel_img.alpha_composite(fig.crop(panel), (0, 0))
    return panel_img


# --------------------------------------------------------------------------- composite card
def _rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    mask = Image.new("L", (size[0] * 3, size[1] * 3), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0] * 3 - 1, size[1] * 3 - 1), radius=radius * 3, fill=255)
    return mask.resize(size, Image.LANCZOS)


def _paste_card(base: Image.Image, box: tuple[int, int, int, int], radius: int = 26, shadow: bool = True) -> None:
    x0, y0, x1, y1 = box
    if shadow:
        layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
        ImageDraw.Draw(layer).rounded_rectangle((x0, y0 + 8, x1, y1 + 8), radius=radius, fill=(17, 24, 39, 26))
        layer = layer.filter(ImageFilter.GaussianBlur(14))
        base.alpha_composite(layer)
    d = ImageDraw.Draw(base)
    d.rounded_rectangle(box, radius=radius, fill=(255, 255, 255, 255), outline=LINE + (255,), width=1)


def _cover(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    return ImageOps.fit(img, size, Image.LANCZOS, centering=(0.5, 0.35))


def _contain(img: Image.Image, size: tuple[int, int], bg: tuple[int, int, int]) -> Image.Image:
    canvas = Image.new("RGB", size, bg)
    fitted = ImageOps.contain(img, size, Image.LANCZOS)
    canvas.paste(fitted, ((size[0] - fitted.width) // 2, (size[1] - fitted.height) // 2))
    return canvas


def _compose_card(items: list[WardrobeItem], thumbs: list[Optional[Image.Image]], body: BodyParams, model_kind: str, model_id: str, photo: Optional[Image.Image]) -> Image.Image:
    base = Image.new("RGBA", (W, H), BG + (255,))
    d = ImageDraw.Draw(base)

    # header
    d.text((40, 34), "LOOK PREVIEW", font=_font("bold", 13), fill=MUTED)
    d.text((40, 54), "Your outfit, styled", font=_font("serif", 34), fill=INK)

    panel = (40, 116, 566, 1118)
    _paste_card(base, panel, radius=30)
    pw, ph = panel[2] - panel[0], panel[3] - panel[1]
    if photo is not None:
        inner = _cover(photo, (pw - 2, ph - 2)).convert("RGBA")
        base.paste(inner, (panel[0] + 1, panel[1] + 1), _rounded_mask((pw - 2, ph - 2), 29))
        label = "Your photo"
    else:
        mannequin = _render_mannequin_panel(items, body, panel)
        base.paste(mannequin, (panel[0], panel[1]), _rounded_mask((pw, ph), 30))
        shape = body.shape.replace("-", " ").capitalize()
        kind = {"avatar": "Avatar", "studio": "Studio model", "custom": "Custom body", "photo": "Avatar"}.get(model_kind, "Avatar")
        label = f"{kind} · {shape} · {body.height_cm:.0f} cm"
    d = ImageDraw.Draw(base)
    lf = _font("sans", 14)
    tw = _text_w(d, label, lf)
    chip = (panel[0] + 22, panel[1] + 20, panel[0] + 22 + int(tw) + 28, panel[1] + 52)
    d.rounded_rectangle(chip, radius=16, fill=(255, 255, 255, 235), outline=LINE + (255,))
    d.text((chip[0] + 14, chip[1] + 8), label, font=lf, fill=MUTED)

    # right column: garment cards
    cx0, cx1 = 600, 862
    d.text((cx0, 126), f"IN THIS LOOK · {len(items)} PIECE{'S' if len(items) != 1 else ''}", font=_font("bold", 13), fill=MUTED)
    shown = list(zip(items, thumbs))[:6]
    top_y, bottom_y, gap = 156, 1118, 14
    n = max(1, len(shown))
    card_h = int(min(168, (bottom_y - top_y - gap * (n - 1)) / n))
    for idx, (item, thumb) in enumerate(shown):
        y0 = top_y + idx * (card_h + gap)
        box = (cx0, y0, cx1, y0 + card_h)
        _paste_card(base, box, radius=20)
        d = ImageDraw.Draw(base)
        ts = min(card_h - 24, 96)
        ty0 = y0 + (card_h - ts) // 2
        c = _rgb(item.color_hex)
        if thumb is not None:
            tile = _contain(thumb, (ts, ts), (244, 244, 246))
        else:
            tile = Image.new("RGB", (ts, ts), _shade(c, 0.0))
            ImageDraw.Draw(tile).rectangle((0, ts - ts // 4, ts, ts), fill=_shade(c, -0.12))
        base.paste(tile.convert("RGBA"), (cx0 + 12, ty0), _rounded_mask((ts, ts), 14))
        tx = cx0 + 12 + ts + 14
        avail = cx1 - tx - 12
        nf, sf = _font("bold", 15), _font("sans", 12)
        lines = _wrap(d, item.name, nf, avail, 2)
        ty = y0 + 16
        for line in lines:
            d.text((tx, ty), line, font=nf, fill=INK)
            ty += 20
        sub = _wrap(d, f"{item.type} · {item.category}", sf, avail, 1)[0]
        d.text((tx, ty + 2), sub, font=sf, fill=MUTED)
        sy = y0 + card_h - 40
        d.ellipse((tx, sy, tx + 18, sy + 18), fill=c + (255,), outline=(0, 0, 0, 40), width=1)
        d.text((tx + 26, sy + 1), _wrap(d, item.color, sf, avail - 26, 1)[0], font=sf, fill=INK)
    if len(items) > 6:
        d.text((cx0, bottom_y + 4), f"+ {len(items) - 6} more", font=_font("sans", 12), fill=MUTED)

    # caption
    cap = "Wardrobe AI · Look Preview"
    d.text(((W - _text_w(d, cap, _font("sans", 13))) / 2, 1150), cap, font=_font("sans", 13), fill=MUTED)
    return base.convert("RGB")


# --------------------------------------------------------------------------- Gemini path
async def _render_gemini(items: list[WardrobeItem], thumbs: list[Optional[Image.Image]], photo: Image.Image) -> Optional[str]:
    from google.genai import errors, types

    client = gemini_ai._get_client()  # noqa: SLF001
    buf = io.BytesIO()
    person = photo.convert("RGB")
    person.thumbnail((1280, 1280))
    person.save(buf, format="JPEG", quality=88)
    contents: list = [types.Part.from_bytes(data=buf.getvalue(), mime_type="image/jpeg")]
    described: list[str] = []
    for item, thumb in zip(items, thumbs):
        described.append(f"{item.name} ({item.color} {item.type})")
        if thumb is not None:
            tb = io.BytesIO()
            g = thumb.convert("RGB")
            g.thumbnail((768, 768))
            g.save(tb, format="JPEG", quality=85)
            contents.append(types.Part.from_bytes(data=tb.getvalue(), mime_type="image/jpeg"))
    contents.append(
        "The first image is the person. The following images (if any) are the garments to wear. "
        "Create a realistic, full head-to-toe photo of THIS person (same face, hair, skin tone, body shape and pose) "
        f"wearing exactly these pieces: {', '.join(described)}. "
        "Match each garment's color, cut and details, keep natural lighting and fabric drape, use a clean neutral studio background, "
        "and do not add extra clothing, text or logos."
    )
    cfg = types.GenerateContentConfig(response_modalities=["TEXT", "IMAGE"], temperature=0.4)
    for attempt in range(3):
        try:
            resp = await client.aio.models.generate_content(model=config.GEMINI_IMAGE_MODEL, contents=contents, config=cfg)
            for cand in (resp.candidates or [])[:1]:
                for part in (cand.content.parts if cand.content and cand.content.parts else []):
                    inline = getattr(part, "inline_data", None)
                    if inline is not None and inline.data:
                        with Image.open(io.BytesIO(inline.data)) as im:
                            return _save(im)
            raise ValueError("Gemini returned no image")
        except errors.APIError as exc:
            if getattr(exc, "code", None) in (429, 500, 503) and attempt < 2:
                await asyncio.sleep(2 ** attempt + 0.3)
                continue
            raise
    return None


# --------------------------------------------------------------------------- public API
async def render_tryon(
    items: list[WardrobeItem],
    model_kind: str,
    model_id: str,
    body: BodyParams,
    photo: Optional[Image.Image],
) -> TryOnResult:
    try:
        thumbs = await _fetch_all(items)
        note = ""
        if photo is not None and gemini_ai.is_configured():
            try:
                url = await _render_gemini(items, thumbs, photo)
                if url:
                    return TryOnResult(image_url=url, method="gemini", message="Rendered by Gemini from your photo and the selected pieces.")
            except Exception as exc:  # noqa: BLE001
                gemini_ai._set_error(f"{type(exc).__name__}: {exc}")  # noqa: SLF001
                logger.warning("Gemini try-on failed, using composite: %s", exc)
                note = " Gemini was unavailable, so this is the local preview."
        card = await asyncio.to_thread(_compose_card, items, thumbs, body, model_kind, model_id, photo)
        url = await asyncio.to_thread(_save, card)
        if photo is not None and not note:
            note = " Add a Gemini API key for a realistic render of you wearing the pieces."
        return TryOnResult(image_url=url, method="composite", message="Look preview composed locally." + note)
    except Exception as exc:  # noqa: BLE001
        logger.exception("render_tryon failed")
        return TryOnResult(image_url=None, method="local", message=f"Could not render the preview on the server ({type(exc).__name__}); showing the instant local preview instead.")
