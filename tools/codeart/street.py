"""Code-made street textures: seamless 512x512 tiles for the sidewalk and the asphalt.

Every feature (noise, slab joints, cracks, gum, oil stains, aggregate) is drawn with
wrap-around so the tile repeats with no visible seam. Seeded: same seed, same pixels.

Run:  python3 tools/codeart/street.py [--preview]  -> public/tiles/code-sidewalk.jpg, code-asphalt.jpg
"""

from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from common import fbm, hex_rgb, value_noise  # noqa: E402

N = 512
OUT = Path(__file__).resolve().parents[2] / "public" / "tiles"


def wrap_draw(img: Image.Image, fn) -> None:
    """Call fn(draw, dx, dy) at the 9 wrap offsets so features crossing an edge reappear opposite."""
    d = ImageDraw.Draw(img)
    for dy in (-N, 0, N):
        for dx in (-N, 0, N):
            fn(d, dx, dy)


def crack_path(rng: random.Random, x: float, y: float, steps: int, step: float, ang: float) -> list[tuple[float, float]]:
    pts = [(x, y)]
    for _ in range(steps):
        ang += rng.uniform(-0.6, 0.6)
        x += math.cos(ang) * step
        y += math.sin(ang) * step
        pts.append((x, y))
    return pts


def sidewalk(seed: int = 7) -> Image.Image:
    rng = np.random.default_rng(seed)
    pr = random.Random(seed)
    base = np.array(hex_rgb("#6b6763"), float)
    n = fbm(N, N, 4, 6, rng, periodic=True)
    grain = value_noise(N, N, 170, rng, periodic=True)
    stain = fbm(N, N, 4, 4, rng, periodic=True)
    k = 0.84 + n * 0.20
    k += np.where(grain > 0.83, 0.16, 0) - np.where(grain < 0.12, 0.14, 0)  # aggregate speckle
    k -= np.clip(stain - 0.62, 0, 1) * 0.30  # grime pooling (subtle, so the tile does not read as repeating)
    # slabs: 4x4 per tile, each with its own tone and a bevelled joint
    slab = N // 2
    yy, xx = np.mgrid[0:N, 0:N]
    sid = (yy // slab) * 2 + (xx // slab)
    tones = np.array([pr.uniform(0.95, 1.04) for _ in range(4)])
    k *= tones[sid]
    bx, by = xx % slab, yy % slab
    joint = (bx < 4) | (by < 4)
    k = np.where(joint, 0.55 + n * 0.1, k)
    k += np.where((bx >= 4) & (bx < 7), 0.08, 0) + np.where((by >= 4) & (by < 7), 0.08, 0)  # lit bevel
    k -= np.where(bx > slab - 4, 0.07, 0) + np.where(by > slab - 4, 0.07, 0)  # shadow bevel
    # warm/cool split: a touch of ochre in the light, blue in the dark (keeps it from going grey)
    arr = base[None, None, :] * k[..., None]
    arr[..., 0] += (k - 0.85) * 22
    arr[..., 2] += (0.85 - k) * 26
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")

    over = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    # hairline cracks
    for _ in range(3):
        pts = crack_path(pr, pr.uniform(0, N), pr.uniform(0, N), pr.randint(6, 11), pr.uniform(9, 16), pr.uniform(0, math.tau))
        wrap_draw(over, lambda d, dx, dy, p=pts: d.line([(x + dx, y + dy) for x, y in p], fill=(28, 26, 30, 150), width=2))
        wrap_draw(over, lambda d, dx, dy, p=pts: d.line([(x + dx + 1, y + dy + 1) for x, y in p], fill=(200, 196, 186, 60), width=1))
    # flattened gum spots
    for _ in range(18):
        x, y, r = pr.uniform(0, N), pr.uniform(0, N), pr.uniform(2, 4.5)
        wrap_draw(over, lambda d, dx, dy, x=x, y=y, r=r: d.ellipse((x - r + dx, y - r * 0.8 + dy, x + r + dx, y + r * 0.8 + dy), fill=(40, 36, 38, 120)))
    # a few dark drip stains
    for _ in range(3):
        x, y, r = pr.uniform(0, N), pr.uniform(0, N), pr.uniform(10, 20)
        wrap_draw(over, lambda d, dx, dy, x=x, y=y, r=r: d.ellipse((x - r + dx, y - r * 0.7 + dy, x + r + dx, y + r * 0.7 + dy), fill=(30, 26, 24, 35)))
    img = img.convert("RGBA")
    img.alpha_composite(over.filter(ImageFilter.GaussianBlur(0.6)))
    return img.convert("RGB")


def asphalt(seed: int = 19) -> Image.Image:
    rng = np.random.default_rng(seed)
    pr = random.Random(seed)
    base = np.array(hex_rgb("#4a464a"), float)
    n = fbm(N, N, 6, 6, rng, periodic=True)
    agg = value_noise(N, N, 220, rng, periodic=True)
    agg2 = value_noise(N, N, 90, rng, periodic=True)
    wear = fbm(N, N, 4, 3, rng, periodic=True)
    k = 0.84 + n * 0.16 + (wear - 0.5) * 0.06
    k += np.where(agg > 0.86, 0.32, 0) + np.where((agg2 > 0.9), 0.18, 0)  # light stones
    k -= np.where(agg < 0.1, 0.18, 0)
    arr = base[None, None, :] * k[..., None]
    arr[..., 0] += 4  # slightly warm, like the hand-made road
    arr[..., 2] += 2
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

    over = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    # tar-sealed cracks: dark glossy meanders with a faint specular edge
    for _ in range(2):
        pts = crack_path(pr, pr.uniform(0, N), pr.uniform(0, N), pr.randint(8, 14), pr.uniform(8, 13), pr.uniform(0, math.tau))
        wrap_draw(over, lambda d, dx, dy, p=pts: d.line([(x + dx, y + dy) for x, y in p], fill=(14, 14, 18, 170), width=4, joint="curve"))
        wrap_draw(over, lambda d, dx, dy, p=pts: d.line([(x + dx - 1, y + dy - 2) for x, y in p], fill=(120, 126, 150, 70), width=1))
    # oil stains: soft blobs with a slight rainbow-free dark sheen
    for _ in range(3):
        x, y, r = pr.uniform(0, N), pr.uniform(0, N), pr.uniform(14, 28)
        wrap_draw(over, lambda d, dx, dy, x=x, y=y, r=r: d.ellipse((x - r + dx, y - r * 0.55 + dy, x + r + dx, y + r * 0.55 + dy), fill=(10, 10, 14, 45)))
    img.alpha_composite(over.filter(ImageFilter.GaussianBlur(0.8)))
    return img.convert("RGB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    sw, ap = sidewalk(), asphalt()
    sw.save(OUT / "code-sidewalk.jpg", quality=90)
    ap.save(OUT / "code-asphalt.jpg", quality=90)
    print("code-sidewalk.jpg, code-asphalt.jpg", sw.size)
    if "--preview" in sys.argv:
        # 2x2 repeats of each, side by side with the hand-made originals, so seams and tone show
        def rep(im: Image.Image) -> Image.Image:
            s = im.resize((256, 256))
            out = Image.new("RGB", (512, 512))
            for x in (0, 256):
                for y in (0, 256):
                    out.paste(s, (x, y))
            return out
        orig_s = Image.open(OUT / "sidewalk.jpg").convert("RGB")
        orig_a = Image.open(OUT / "asphalt.jpg").convert("RGB")
        sheet = Image.new("RGB", (512 * 4 + 30, 512), (30, 30, 40))
        for i, im in enumerate((orig_s, sw, orig_a, ap)):
            sheet.paste(rep(im), (i * 522, 0))
        sheet.save("/tmp/fxprev/street.png")


if __name__ == "__main__":
    main()
