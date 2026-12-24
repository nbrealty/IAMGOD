"""Shared helpers for I AM GOD's code-made art.

Everything here builds pixels from math: seeded value noise and fBm, materials (stucco,
brick, wood, concrete), neon text with glow, glass with reflections, and the house finishing
pass that matches the hand-made facades (upper-left key light, ambient occlusion, a bold dark
sticker outline). Every generator takes a seed, so the same seed gives the same pixels.
"""

from __future__ import annotations

import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_DIR = "/usr/share/fonts"
FONTS = {
    "display": f"{FONT_DIR}/opentype/inter/InterDisplay-Bold.otf",
    "black": f"{FONT_DIR}/opentype/inter/Inter-ExtraBold.otf",
    "serif": f"{FONT_DIR}/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "sans": f"{FONT_DIR}/truetype/dejavu/DejaVuSans-Bold.ttf",
}


def font(kind: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONTS[kind], size)


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def shade(c: tuple[int, int, int], k: float) -> tuple[int, int, int]:
    """k<1 darkens with a slight cool hue shift, k>1 lightens toward warm white."""
    r, g, b = c
    if k < 1:
        return (int(r * k * 0.95), int(g * k * 0.97), int(min(255, b * k * 1.05 + 6)))
    t = min(1.0, k - 1)
    return (int(r + (255 - r) * t), int(g + (248 - g) * t), int(b + (230 - b) * t))


# ---- noise ------------------------------------------------------------------


def value_noise(w: int, h: int, cells: int, rng: np.random.Generator, periodic: bool = False) -> np.ndarray:
    """Smooth value noise in [0,1]. periodic=True wraps so the result tiles seamlessly."""
    cx = cells
    cy = max(1, round(cells * h / w))
    grid = rng.random((cy + 1, cx + 1))
    if periodic:
        grid[-1, :] = grid[0, :]
        grid[:, -1] = grid[:, 0]
    ys = np.linspace(0, cy, h, endpoint=not periodic)
    xs = np.linspace(0, cx, w, endpoint=not periodic)
    y0 = np.minimum(np.floor(ys).astype(int), cy - 1)
    x0 = np.minimum(np.floor(xs).astype(int), cx - 1)
    fy = ys - y0
    fx = xs - x0
    fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    a = grid[y0][:, x0]
    b = grid[y0][:, x0 + 1]
    c = grid[y0 + 1][:, x0]
    d = grid[y0 + 1][:, x0 + 1]
    fx = fx[None, :]
    fy = fy[:, None]
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy


def fbm(w: int, h: int, base_cells: int, octaves: int, rng: np.random.Generator, periodic: bool = False) -> np.ndarray:
    out = np.zeros((h, w))
    amp, norm, cells = 0.5, 0.0, base_cells
    for _ in range(octaves):
        out += amp * value_noise(w, h, cells, rng, periodic)
        norm += amp
        amp *= 0.5
        cells *= 2
    return out / norm


def to_img(arr: np.ndarray, alpha: np.ndarray | None = None) -> Image.Image:
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    if alpha is None:
        return Image.fromarray(arr, "RGB").convert("RGBA")
    a = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([arr, a]), "RGBA")


# ---- materials (full-canvas RGB arrays you paste through a mask) --------------


def stucco(w: int, h: int, color: str, rng: np.random.Generator) -> np.ndarray:
    base = np.array(hex_rgb(color), dtype=float)
    n = fbm(w, h, 6, 6, rng)
    fine = fbm(w, h, 90, 2, rng)
    stain = fbm(w, h, 3, 4, rng)
    k = 0.84 + n * 0.26 + (fine - 0.5) * 0.16
    # water-stain streaks running down from the top
    streak = value_noise(w, h, 40, rng)[0:1, :].repeat(h, 0)
    yy = np.linspace(0, 1, h)[:, None]
    k -= np.clip(streak - 0.62, 0, 1) * 0.9 * np.exp(-yy * 3.5)
    k -= np.clip(stain - 0.6, 0, 1) * 0.35
    return base[None, None, :] * k[..., None]


def brick(w: int, h: int, color: str, mortar: str, rng: np.random.Generator, bw: int = 64, bh: int = 26) -> np.ndarray:
    base = np.array(hex_rgb(color), dtype=float)
    mort = np.array(hex_rgb(mortar), dtype=float)
    yy, xx = np.mgrid[0:h, 0:w]
    row = yy // bh
    xo = (xx + (row % 2) * (bw // 2))
    col = xo // bw
    bx = xo % bw
    by = yy % bh
    m = 3
    is_mortar = (bx < m) | (by < m)
    # per-brick colour variation
    ids = (row * 7919 + col * 104729) % 9973
    rnd = np.random.default_rng(int(rng.integers(1 << 30))).random(9973)
    var = 0.82 + rnd[ids] * 0.30
    n = fbm(w, h, 50, 3, rng)
    k = var * (0.9 + n * 0.2)
    # bevel: light top-left edge, dark bottom-right edge per brick
    k = k + np.where((by >= m) & (by < m + 3), 0.10, 0) - np.where(by > bh - 4, 0.12, 0)
    k = k - np.where(bx > bw - 4, 0.08, 0)
    out = base[None, None, :] * k[..., None]
    out[is_mortar] = mort * (0.85 + n[is_mortar, None] * 0.2)
    return out


def wood(w: int, h: int, color: str, rng: np.random.Generator, plank: int = 40) -> np.ndarray:
    base = np.array(hex_rgb(color), dtype=float)
    yy, xx = np.mgrid[0:h, 0:w]
    grain = fbm(w, h, 4, 5, rng)
    rings = np.sin((xx * 0.02 + grain * 18)) * 0.5 + 0.5
    k = 0.8 + rings * 0.18 + grain * 0.1
    k = np.where((xx % plank) < 3, 0.55, k)
    return base[None, None, :] * k[..., None]


def concrete(w: int, h: int, color: str, rng: np.random.Generator, periodic: bool = True) -> np.ndarray:
    base = np.array(hex_rgb(color), dtype=float)
    n = fbm(w, h, 4, 6, rng, periodic)
    speck = value_noise(w, h, max(8, w // 3), rng, periodic)
    k = 0.85 + n * 0.25
    k += np.where(speck > 0.86, 0.12, 0) - np.where(speck < 0.1, 0.12, 0)
    return base[None, None, :] * k[..., None]


def paste_material(canvas: Image.Image, mat: np.ndarray, box: tuple[int, int, int, int], radius: int = 0) -> None:
    x0, y0, x1, y1 = box
    mask = Image.new("L", canvas.size, 0)
    d = ImageDraw.Draw(mask)
    if radius:
        d.rounded_rectangle(box, radius, fill=255)
    else:
        d.rectangle(box, fill=255)
    tex = to_img(mat[: canvas.height, : canvas.width])
    canvas.paste(tex, (0, 0), mask)


# ---- lighting ----------------------------------------------------------------


def gradient_v(w: int, h: int, top: tuple, bottom: tuple) -> Image.Image:
    t = np.linspace(0, 1, h)[:, None, None]
    a = np.array(top, float)[None, None, :]
    b = np.array(bottom, float)[None, None, :]
    arr = a + (b - a) * t
    arr = np.repeat(arr, w, axis=1)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA" if len(top) == 4 else "RGB")


def glow(canvas: Image.Image, layer: Image.Image, radius: float, strength: float = 1.0) -> None:
    """Additive-ish bloom: blur a layer and screen it onto the canvas."""
    blur = layer.filter(ImageFilter.GaussianBlur(radius))
    if strength != 1.0:
        a = np.array(blur).astype(float)
        a[..., 3] *= strength
        blur = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    canvas.alpha_composite(blur)


def neon_text(canvas: Image.Image, xy: tuple[int, int], text: str, fnt, color: str, anchor: str = "mm",
              tube: str = "#fff6e8", outline: str = "#1a0f14", glow_r: float = 22) -> None:
    c = hex_rgb(color)
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.text(xy, text, font=fnt, fill=c + (255,), anchor=anchor, stroke_width=max(4, fnt.size // 14), stroke_fill=c + (255,))
    glow(canvas, layer, glow_r * 1.6, 1.0)
    glow(canvas, layer, glow_r, 1.4)
    glow(canvas, layer, glow_r / 3, 1.0)
    d2 = ImageDraw.Draw(canvas)
    d2.text(xy, text, font=fnt, fill=c + (255,), anchor=anchor, stroke_width=max(5, fnt.size // 11), stroke_fill=hex_rgb(outline) + (255,))
    d2.text(xy, text, font=fnt, fill=c + (255,), anchor=anchor, stroke_width=max(2, fnt.size // 30), stroke_fill=c + (255,))
    # hot core: the tube colour, inset so the coloured rim shows around it
    core = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(core).text(xy, text, font=fnt, fill=hex_rgb(tube) + (255,), anchor=anchor)
    core = core.filter(ImageFilter.MinFilter(3)) if fnt.size > 60 else core
    canvas.alpha_composite(core)


def painted_text(canvas: Image.Image, xy, text, fnt, fill: str, outline: str = "#1a0f14", shadow: str = "#000000", anchor="mm") -> None:
    d = ImageDraw.Draw(canvas)
    sw = max(4, fnt.size // 10)
    d.text((xy[0] + sw // 2 + 2, xy[1] + sw // 2 + 3), text, font=fnt, fill=hex_rgb(shadow) + (150,), anchor=anchor, stroke_width=sw, stroke_fill=hex_rgb(shadow) + (150,))
    d.text(xy, text, font=fnt, fill=hex_rgb(fill) + (255,), anchor=anchor, stroke_width=sw, stroke_fill=hex_rgb(outline) + (255,))
    # top highlight: re-draw the upper half of the glyphs slightly lighter
    hl = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(hl).text(xy, text, font=fnt, fill=shade(hex_rgb(fill), 1.35) + (255,), anchor=anchor)
    bbox = ImageDraw.Draw(hl).textbbox(xy, text, font=fnt, anchor=anchor)
    m = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(m).rectangle((bbox[0], bbox[1], bbox[2], (bbox[1] + bbox[3]) // 2), fill=150)
    canvas.paste(hl, (0, 0), Image.composite(hl.getchannel("A"), Image.new("L", canvas.size, 0), m))


def glass(canvas: Image.Image, box, interior: str, rng: random.Random, warm: bool = True, goods: str = "jars") -> None:
    """A lit shop window: warm interior gradient, shelves of goods, diagonal reflections, frame."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    top = hex_rgb(interior)
    g = gradient_v(w, h, shade(top, 1.25) + (255,), shade(top, 0.55) + (255,))
    canvas.alpha_composite(g, (x0, y0))
    d = ImageDraw.Draw(canvas)
    # shelves with little goods
    shelves = max(2, h // 150)
    for s in range(shelves):
        sy = y0 + int(h * (s + 1) / (shelves + 1))
        d.rectangle((x0, sy, x1, sy + 8), fill=shade(top, 0.45))
        x = x0 + 10
        while x < x1 - 30:
            hue = rng.choice(["#e85a4f", "#f2c14e", "#4fb0c6", "#9b6ad6", "#7ccf6b", "#f08ab0", "#f4efe2"])
            col = hex_rgb(hue)
            if goods == "donuts":
                r = rng.randint(16, 22)
                d.ellipse((x, sy - r * 1.4, x + r * 2, sy), fill=(214, 150, 84), outline=(60, 30, 14), width=3)
                d.ellipse((x + 2, sy - r * 1.4, x + r * 2 - 2, sy - r * 0.5), fill=col)
                d.ellipse((x + r * 0.7, sy - r * 0.95, x + r * 1.3, sy - r * 0.6), fill=(60, 30, 20))
                x += r * 2 + rng.randint(3, 8)
            elif goods == "bowls":
                r = rng.randint(20, 28)
                d.pieslice((x, sy - r * 1.6, x + r * 2, sy + r * 0.2), 0, 180, fill=col, outline=(40, 14, 14), width=3)
                d.line([(x + r * 0.4, sy - r * 0.9), (x + r * 1.6, sy - r * 0.9)], fill=(250, 240, 220), width=3)
                x += r * 2 + rng.randint(6, 12)
            elif goods == "comics":
                gw, gh = rng.randint(38, 52), rng.randint(56, 74)
                d.rectangle((x, sy - gh, x + gw, sy), fill=col, outline=(20, 14, 20), width=3)
                d.rectangle((x + 4, sy - gh + 4, x + gw - 4, sy - gh + 16), fill=(250, 250, 240))
                d.ellipse((x + gw * 0.25, sy - gh * 0.6, x + gw * 0.75, sy - gh * 0.15), fill=shade(col, 0.55))
                x += gw + rng.randint(4, 9)
            elif goods == "bottles":
                gw, gh = rng.randint(14, 22), rng.randint(60, 92)
                d.rounded_rectangle((x, sy - gh * 0.7, x + gw, sy), 4, fill=col, outline=shade(col, 0.35), width=3)
                d.rectangle((x + gw * 0.3, sy - gh, x + gw * 0.7, sy - gh * 0.7), fill=shade(col, 0.6))
                d.rectangle((x + 3, sy - gh * 0.6, x + 6, sy - 8), fill=shade(col, 1.4))
                x += gw + rng.randint(5, 11)
            else:
                gw = rng.randint(18, 46)
                gh = rng.randint(24, 70)
                d.rounded_rectangle((x, sy - gh, x + gw, sy), 5, fill=col, outline=shade(col, 0.4), width=3)
                d.rectangle((x + 3, sy - gh + 4, x + 8, sy - 6), fill=shade(col, 1.3))
                x += gw + rng.randint(4, 14)
    # reflections: two soft diagonal bands
    refl = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    rd = ImageDraw.Draw(refl)
    for off, wid, a in ((0.15, 0.10, 70), (0.42, 0.05, 50)):
        px = x0 + int(w * off)
        rd.polygon([(px, y1), (px + int(w * wid), y1), (px + int(w * wid) + int(h * 0.55), y0), (px + int(h * 0.55), y0)], fill=(255, 255, 255, a))
    clip = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(clip).rectangle(box, fill=255)
    refl.putalpha(Image.fromarray(np.minimum(np.array(refl.getchannel("A")), np.array(clip))))
    canvas.alpha_composite(refl.filter(ImageFilter.GaussianBlur(3)))
    if warm:
        lg = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        ImageDraw.Draw(lg).rectangle(box, fill=(255, 190, 110, 70))
        glow(canvas, lg, 30, 0.8)


def plant(canvas: Image.Image, cx: int, base_y: int, size: int, rng: random.Random, pot: str = "#b8643a") -> None:
    d = ImageDraw.Draw(canvas)
    leaf_dark = (34, 92, 52)
    leaf = (66, 150, 78)
    leaf_hi = (130, 205, 110)
    for i in range(int(size / 6)):
        ang = rng.uniform(-math.pi * 0.95, -math.pi * 0.05)
        ln = rng.uniform(size * 0.45, size * 0.95)
        ex = cx + math.cos(ang) * ln
        ey = base_y - size * 0.55 + math.sin(ang) * ln * 0.8
        mx, my = (cx + ex) / 2, (base_y - size * 0.5 + ey) / 2
        wv = size * 0.09
        poly = [(cx, base_y - size * 0.5), (mx - wv, my - wv * 0.3), (ex, ey), (mx + wv, my + wv * 0.3)]
        c = rng.choice([leaf_dark, leaf, leaf])
        d.polygon(poly, fill=c, outline=(18, 40, 24), width=3)
        d.line([(cx, base_y - size * 0.5), (ex, ey)], fill=leaf_hi if c != leaf_dark else leaf, width=2)
    pc = hex_rgb(pot)
    pw = size * 0.42
    d.polygon([(cx - pw, base_y - size * 0.55), (cx + pw, base_y - size * 0.55), (cx + pw * 0.78, base_y), (cx - pw * 0.78, base_y)],
              fill=pc, outline=(40, 20, 14), width=4)
    d.rectangle((cx - pw - 6, base_y - size * 0.6, cx + pw + 6, base_y - size * 0.5), fill=shade(pc, 1.15), outline=(40, 20, 14), width=4)
    d.polygon([(cx + pw * 0.2, base_y - size * 0.5), (cx + pw, base_y - size * 0.5), (cx + pw * 0.78, base_y), (cx + pw * 0.1, base_y)], fill=shade(pc, 0.78))


def wall_lamp(canvas: Image.Image, cx: int, cy: int, s: int = 1) -> None:
    d = ImageDraw.Draw(canvas)
    lg = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(lg).ellipse((cx - 60 * s, cy - 50 * s, cx + 60 * s, cy + 80 * s), fill=(255, 196, 110, 150))
    glow(canvas, lg, 40, 1.0)
    d.rectangle((cx - 6, cy - 40, cx + 6, cy - 18), fill=(40, 30, 26))
    d.polygon([(cx - 26, cy - 18), (cx + 26, cy - 18), (cx + 20, cy + 34), (cx - 20, cy + 34)], fill=(255, 220, 150), outline=(30, 20, 18), width=5)
    d.rectangle((cx - 30, cy - 26, cx + 30, cy - 16), fill=(52, 38, 32), outline=(20, 14, 12), width=3)
    d.rectangle((cx - 22, cy + 32, cx + 22, cy + 42), fill=(52, 38, 32), outline=(20, 14, 12), width=3)


def awning(canvas: Image.Image, box, colors: tuple[str, str], scallops: int = 12) -> None:
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    stripes = scallops
    sw = w / stripes
    slope = int(h * 0.75)
    for i in range(stripes):
        c = hex_rgb(colors[i % 2])
        xa, xb = x0 + i * sw, x0 + (i + 1) * sw
        # slanted canopy: narrower at the top, full width at the front edge
        inset = 0.06 * w
        ta = x0 + inset + (xa - x0) * (1 - 2 * inset / w)
        tb = x0 + inset + (xb - x0) * (1 - 2 * inset / w)
        d.polygon([(ta, y0), (tb, y0), (xb, y0 + slope), (xa, y0 + slope)], fill=c)
        # scalloped valance
        d.rectangle((xa, y0 + slope, xb, y1 - sw * 0.35), fill=shade(c, 0.9))
        d.pieslice((xa, y1 - sw * 0.75, xb, y1 + 0.05 * sw), 0, 180, fill=shade(c, 0.9))
    # vertical shading across the canopy: lighter at top, darker at the fold
    shadeL = gradient_v(w + 2, slope, (255, 255, 255, 50), (0, 0, 0, 60))
    m = layer.getchannel("A").crop((x0, y0, x1 + 2, y0 + slope))
    tmp = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    tmp.paste(shadeL, (x0, y0), m)
    layer.alpha_composite(tmp)
    dd = ImageDraw.Draw(layer)
    dd.line([(x0, y0 + slope), (x1, y0 + slope)], fill=(255, 245, 225, 120), width=4)
    canvas.alpha_composite(layer)
    # dark outline around the whole awning silhouette
    outline_layer(canvas, layer, 5, "#1a0f14")


def outline_layer(canvas: Image.Image, layer: Image.Image, px: int, color: str) -> None:
    a = layer.getchannel("A").point(lambda v: 255 if v > 40 else 0)
    grown = a.filter(ImageFilter.MaxFilter(px * 2 + 1))
    edge = Image.fromarray(np.clip(np.array(grown).astype(int) - np.array(a).astype(int), 0, 255).astype(np.uint8))
    ol = Image.new("RGBA", canvas.size, hex_rgb(color) + (255,))
    ol.putalpha(edge)
    canvas.alpha_composite(ol)


def finish(canvas: Image.Image, outline_px: int = 7, outline: str = "#1a0f14") -> Image.Image:
    """House look: upper-left key light, soft contact darkening at the base, sticker outline."""
    w, h = canvas.size
    arr = np.array(canvas).astype(float)
    a = arr[..., 3:4] / 255
    yy, xx = np.mgrid[0:h, 0:w]
    key = 1.10 - 0.16 * (xx / w) - 0.10 * (yy / h)
    arr[..., :3] *= key[..., None]
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    # sticker outline behind everything
    alpha = out.getchannel("A").point(lambda v: 255 if v > 60 else 0)
    grown = alpha.filter(ImageFilter.MaxFilter(outline_px * 2 + 1)).filter(ImageFilter.GaussianBlur(1.2))
    back = Image.new("RGBA", (w, h), hex_rgb(outline) + (0,))
    back.putalpha(grown)
    back.alpha_composite(out)
    return back


def downsample(img: Image.Image, factor: int) -> Image.Image:
    return img.resize((img.width // factor, img.height // factor), Image.LANCZOS)


def crop_to_content(img: Image.Image, margin: int = 8) -> Image.Image:
    bbox = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    return img.crop((max(0, x0 - margin), max(0, y0 - margin), min(img.width, x1 + margin), min(img.height, y1 + margin)))
