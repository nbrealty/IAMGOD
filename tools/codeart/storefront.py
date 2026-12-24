"""Code-made storefront facades in the house style (front elevation, bold outlines, warm
evening light, neon signage). Each shop is a THEME: wall material + palette + sign + icon.

Run:  python3 tools/codeart/storefront.py            -> writes public/buildings/code-*.png
      python3 tools/codeart/storefront.py --preview  -> also writes a contact sheet to /tmp
"""

from __future__ import annotations

import math
import random
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
from common import (  # noqa: E402
    awning, brick, crop_to_content, downsample, finish, font, glass, glow, hex_rgb, neon_text,
    outline_layer, painted_text, paste_material, plant, shade, stucco, wall_lamp, wood,
)

SS = 2  # supersample: draw at 2x, downsample for clean anti-aliased edges
W, H = 900 * SS, 1100 * SS  # roomy canvas; crop_to_content trims to the art
BODY_W = 820 * SS  # the facade itself spans this width (matches the hand-made shops)
OUT = Path(__file__).resolve().parents[2] / "public" / "buildings"


@dataclass
class Theme:
    stem: str
    name: str
    sub: str
    wall: str  # "stucco" | "brick"
    wall_color: str
    trim: str
    accent: str
    neon: str
    awning: tuple[str, str]
    interior: str
    icon: str
    seed: int
    door: str = "#2f6f5e"
    extra: dict = field(default_factory=dict)


# ---- icons drawn from primitives -------------------------------------------------


def icon_donut(c: Image.Image, cx: int, cy: int, r: int) -> None:
    d = ImageDraw.Draw(c)
    d.ellipse((cx - r, cy - r * 0.8, cx + r, cy + r * 0.8), fill=(214, 150, 84), outline=(40, 22, 14), width=8)
    d.ellipse((cx - r * 0.92, cy - r * 0.76, cx + r * 0.92, cy + r * 0.62), fill=(246, 126, 176), outline=(120, 40, 80), width=5)
    rng = random.Random(3)
    for _ in range(26):
        a = rng.uniform(0, math.tau)
        rr = rng.uniform(r * 0.45, r * 0.82)
        x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr * 0.7
        col = rng.choice([(255, 240, 120), (120, 220, 255), (255, 255, 255), (140, 230, 140)])
        d.rounded_rectangle((x - 9, y - 3, x + 9, y + 3), 3, fill=col)
    d.ellipse((cx - r * 0.3, cy - r * 0.22, cx + r * 0.3, cy + r * 0.22), fill=(40, 22, 30), outline=(40, 22, 14), width=6)
    d.arc((cx - r * 0.8, cy - r * 0.7, cx + r * 0.2, cy + r * 0.2), 200, 260, fill=(255, 220, 235), width=10)


def icon_ramen(c: Image.Image, cx: int, cy: int, r: int) -> None:
    d = ImageDraw.Draw(c)
    for i, dx in enumerate((-r * 0.35, 0, r * 0.35)):
        d.arc((cx + dx - 30, cy - r * 1.25, cx + dx + 30, cy - r * 0.35), 120, 300, fill=(255, 255, 255, 200), width=8)
    d.pieslice((cx - r, cy - r * 0.7, cx + r, cy + r * 0.9), 0, 180, fill=(196, 38, 46), outline=(30, 8, 12), width=8)
    d.ellipse((cx - r, cy - r * 0.18, cx + r, cy + r * 0.18), fill=(240, 196, 120), outline=(30, 8, 12), width=7)
    for k in range(5):
        d.arc((cx - r * 0.8 + k * 30, cy - r * 0.14, cx - r * 0.2 + k * 30, cy + r * 0.1), 180, 360, fill=(255, 236, 170), width=6)
    d.ellipse((cx + r * 0.2, cy - r * 0.12, cx + r * 0.55, cy + r * 0.08), fill=(255, 255, 240), outline=(30, 8, 12), width=4)
    d.ellipse((cx + r * 0.31, cy - r * 0.07, cx + r * 0.44, cy + r * 0.04), fill=(250, 180, 40))
    d.line([(cx - r * 0.2, cy - r * 0.9), (cx + r * 1.05, cy - r * 0.05)], fill=(120, 72, 40), width=10)
    d.line([(cx - r * 0.05, cy - r * 0.95), (cx + r * 1.1, cy - r * 0.15)], fill=(150, 92, 52), width=10)
    d.pieslice((cx - r * 0.5, cy + r * 0.3, cx + r * 0.5, cy + r * 0.7), 0, 180, fill=(140, 20, 30))


def icon_comic(c: Image.Image, cx: int, cy: int, r: int) -> None:
    d = ImageDraw.Draw(c)
    pts = []
    for i in range(24):
        a = i / 24 * math.tau - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.62
        pts.append((cx + math.cos(a) * rr * 1.15, cy + math.sin(a) * rr * 0.9))
    d.polygon(pts, fill=(255, 214, 40), outline=(24, 14, 10), width=8)
    inner = [(cx + (x - cx) * 0.78, cy + (y - cy) * 0.78) for x, y in pts]
    d.polygon(inner, fill=(255, 92, 60))
    painted_text(c, (cx, cy + 4), "POW!", font("black", int(r * 0.62)), "#fff6d8", outline="#1a0f14")


def icon_martini(c: Image.Image, cx: int, cy: int, r: int) -> None:
    layer = Image.new("RGBA", c.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    col = (90, 240, 255, 255)
    d.line([(cx - r, cy - r * 0.6), (cx + r, cy - r * 0.6), (cx, cy + r * 0.3), (cx - r, cy - r * 0.6)], fill=col, width=12, joint="curve")
    d.line([(cx, cy + r * 0.3), (cx, cy + r * 1.0)], fill=col, width=12)
    d.line([(cx - r * 0.5, cy + r * 1.0), (cx + r * 0.5, cy + r * 1.0)], fill=col, width=12)
    d.line([(cx + r * 0.2, cy - r * 1.1), (cx - r * 0.1, cy - r * 0.1)], fill=(255, 120, 220, 255), width=8)
    d.ellipse((cx - r * 0.25, cy - r * 0.42, cx - r * 0.02, cy - r * 0.2), outline=(140, 255, 120, 255), width=8)
    glow(c, layer, 18, 1.4)
    c.alpha_composite(layer)
    w = ImageDraw.Draw(c)
    w.line([(cx - r * 0.95, cy - r * 0.6), (cx + r * 0.95, cy - r * 0.6)], fill=(235, 255, 255), width=4)


def icon_star(c: Image.Image, cx: int, cy: int, r: int) -> None:
    layer = Image.new("RGBA", c.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    pts = []
    for i in range(10):
        a = i / 10 * math.tau - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.45
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    d.polygon(pts, fill=(255, 214, 90, 255))
    glow(c, layer, 22, 1.3)
    ImageDraw.Draw(c).polygon(pts, fill=(255, 226, 120), outline=(60, 30, 10), width=7)
    inner = [(cx + (x - cx) * 0.55, cy + (y - cy) * 0.55 - 6) for x, y in pts]
    ImageDraw.Draw(c).polygon(inner, fill=(255, 246, 200))


ICONS = {"star": icon_star, "donut": icon_donut, "ramen": icon_ramen, "comic": icon_comic, "martini": icon_martini}


# ---- the facade ------------------------------------------------------------------


def build(t: Theme) -> Image.Image:
    rng = np.random.default_rng(t.seed)
    pr = random.Random(t.seed)
    c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(c)

    bx0, bx1 = 110, BODY_W - 110
    top, base = 360 + 200, H - 70
    trim = hex_rgb(t.trim)
    accent = hex_rgb(t.accent)

    # rooftop clutter: AC unit + vent pipe + water tank, behind the parapet
    d.rectangle((bx0 + 120, top - 150, bx0 + 360, top), fill=(120, 126, 136), outline=(26, 22, 26), width=7)
    for k in range(6):
        d.line([(bx0 + 140 + k * 36, top - 130), (bx0 + 140 + k * 36, top - 30)], fill=(84, 88, 98), width=6)
    d.rectangle((bx1 - 260, top - 220, bx1 - 120, top), fill=(150, 108, 72), outline=(26, 18, 16), width=7)
    for k in range(4):
        d.line([(bx1 - 260, top - 200 + k * 50), (bx1 - 120, top - 200 + k * 50)], fill=(96, 66, 44), width=6)
    d.polygon([(bx1 - 280, top - 220), (bx1 - 190, top - 300), (bx1 - 100, top - 220)], fill=(110, 76, 52), outline=(26, 18, 16), width=7)
    d.rectangle((bx0 + 430, top - 110, bx0 + 460, top), fill=(110, 110, 118), outline=(26, 22, 26), width=5)

    # wall
    if t.wall == "brick":
        mat = brick(W, H, t.wall_color, "#cfc3ad", rng, bw=70 * SS // 2, bh=28 * SS // 2)
    else:
        mat = stucco(W, H, t.wall_color, rng)
    paste_material(c, mat, (bx0, top, bx1, base))

    # parapet + cornice: bands of trim with highlight top / shadow underside
    d.rectangle((bx0 - 40, top - 40, bx1 + 40, top + 30), fill=trim, outline=(26, 18, 20), width=7)
    d.rectangle((bx0 - 40, top - 40, bx1 + 40, top - 26), fill=shade(trim, 1.3))
    for x in range(bx0 - 20, bx1 + 30, 70):
        d.rectangle((x, top + 30, x + 34, top + 58), fill=shade(trim, 0.85), outline=(26, 18, 20), width=4)
    ao = Image.new("RGBA", c.size, (0, 0, 0, 0))
    ImageDraw.Draw(ao).rectangle((bx0, top + 58, bx1, top + 110), fill=(0, 0, 0, 90))
    c.alpha_composite(ao.filter(__import__("PIL.ImageFilter", fromlist=["GaussianBlur"]).GaussianBlur(14)))

    # pilasters at both ends
    for px in (bx0, bx1 - 70):
        d.rectangle((px, top + 30, px + 70, base), fill=shade(trim, 0.95), outline=(26, 18, 20), width=6)
        d.rectangle((px + 8, top + 30, px + 20, base), fill=shade(trim, 1.2))
        d.rectangle((px + 54, top + 30, px + 64, base), fill=shade(trim, 0.7))

    # sign board
    sx0, sy0, sx1, sy1 = bx0 + 110, top + 120, bx1 - 110, top + 560
    board = hex_rgb(t.extra.get("board", "#1d1b2e"))
    arch = t.extra.get("sign") == "arch"
    if arch:
        # arched sign: a half-ellipse crown on top of the board
        d.pieslice((sx0 - 18, sy0 - 150, sx1 + 18, sy0 + 170), 180, 360, fill=accent, outline=(20, 12, 16), width=9)
        d.rectangle((sx0 - 18, sy0, sx1 + 18, sy1 + 18), fill=accent, outline=(20, 12, 16), width=9)
        d.rectangle((sx0 - 14, sy0 - 4, sx1 + 14, sy0 + 12), fill=accent)
        d.pieslice((sx0, sy0 - 132, sx1, sy0 + 152), 180, 360, fill=board)
        d.rounded_rectangle((sx0, sy0, sx1, sy1), 20, fill=board, outline=shade(accent, 0.6), width=6)
        d.rectangle((sx0 + 4, sy0 - 4, sx1 - 4, sy0 + 20), fill=board)
    else:
        d.rounded_rectangle((sx0 - 18, sy0 - 18, sx1 + 18, sy1 + 18), 40, fill=accent, outline=(20, 12, 16), width=9)
        d.rounded_rectangle((sx0, sy0, sx1, sy1), 30, fill=board, outline=shade(accent, 0.6), width=6)
    # sunburst rays painted on the board behind the lettering (house signs are never flat)
    rays = Image.new("RGBA", c.size, (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rays)
    rc = shade(board, 1.6)
    rcx, rcy = (sx0 + sx1) // 2, sy0 + 130
    for k in range(18):
        a0 = k / 18 * math.tau
        a1 = a0 + math.tau / 36
        rdraw.polygon([(rcx, rcy), (rcx + math.cos(a0) * 900, rcy + math.sin(a0) * 900), (rcx + math.cos(a1) * 900, rcy + math.sin(a1) * 900)], fill=rc + (60,))
    clipm = Image.new("L", c.size, 0)
    ImageDraw.Draw(clipm).rounded_rectangle((sx0 + 8, sy0 + 8, sx1 - 8, sy1 - 8), 24, fill=255)
    if arch:
        ImageDraw.Draw(clipm).pieslice((sx0 + 8, sy0 - 124, sx1 - 8, sy0 + 144), 180, 360, fill=255)
    rays.putalpha(Image.fromarray(np.minimum(np.array(rays.getchannel("A")), np.array(clipm))))
    c.alpha_composite(rays)
    # marquee bulbs around the board
    bulbs = Image.new("RGBA", c.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(bulbs)
    per = 2 * ((sx1 - sx0) + (sy1 - sy0))
    n = 46
    for i in range(n):
        s = i / n * per
        if s < sx1 - sx0:
            x, y = sx0 + s, sy0 - 9
        elif s < (sx1 - sx0) + (sy1 - sy0):
            x, y = sx1 + 9, sy0 + (s - (sx1 - sx0))
        elif s < 2 * (sx1 - sx0) + (sy1 - sy0):
            x, y = sx1 - (s - (sx1 - sx0) - (sy1 - sy0)), sy1 + 9
        else:
            x, y = sx0 - 9, sy1 - (s - 2 * (sx1 - sx0) - (sy1 - sy0))
        bd.ellipse((x - 9, y - 9, x + 9, y + 9), fill=(255, 236, 170, 255))
    glow(c, bulbs, 10, 1.2)
    c.alpha_composite(bulbs)

    icx = (sx0 + sx1) // 2
    ICONS[t.icon](c, icx, sy0 + (40 if arch else 110), 120 if arch else 100)
    neon_text(c, (icx, sy0 + 290), t.name, font("display", 140 if len(t.name) <= 9 else 112), t.neon,
              tube=t.extra.get("tube", "#fff3f8"), glow_r=26)
    painted_text(c, (icx, sy0 + 400), t.sub, font("black", 54), "#fff2d6", outline="#1a0f14")

    # wall lamps flanking the sign
    wall_lamp(c, bx0 + 50 + 70, sy1 + 120)
    wall_lamp(c, bx1 - 50 - 70, sy1 + 120)

    # awning
    ay0 = sy1 + 170
    awning(c, (bx0 + 70, ay0, bx1 - 70, ay0 + 210), t.awning, scallops=14)

    # storefront: two windows + door, wood frame
    fy0, fy1 = ay0 + 250, base - 130
    frame = hex_rgb(t.extra.get("frame", "#4a2c1c"))
    d.rectangle((bx0 + 70, fy0 - 20, bx1 - 70, base - 100), fill=frame, outline=(20, 12, 10), width=7)
    door_w = 230
    dx0 = (bx0 + bx1 - door_w) // 2
    goods = t.extra.get("goods", "jars")
    glass(c, (bx0 + 110, fy0, dx0 - 40, fy1), t.interior, pr, goods=goods)
    glass(c, (dx0 + door_w + 40, fy0, bx1 - 110, fy1), t.interior, pr, goods=goods)
    d = ImageDraw.Draw(c)
    for gx0, gx1 in ((bx0 + 110, dx0 - 40), (dx0 + door_w + 40, bx1 - 110)):
        d.rectangle((gx0, fy0, gx1, fy1), outline=(20, 12, 10), width=8)
        mid = (gx0 + gx1) // 2
        d.line([(mid, fy0), (mid, fy1)], fill=frame, width=12)
        d.line([(gx0, fy0 + 120), (gx1, fy0 + 120)], fill=frame, width=10)
    # window decal text
    painted_text(c, ((bx0 + 110 + dx0 - 40) // 2, fy0 + 60), t.extra.get("decal_l", "OPEN LATE"), font("black", 40), "#fff6e0")
    painted_text(c, ((dx0 + door_w + 40 + bx1 - 110) // 2, fy0 + 60), t.extra.get("decal_r", "COME IN"), font("black", 40), "#fff6e0")

    # door
    door = hex_rgb(t.door)
    mat = wood(W, H, t.door, rng, plank=60)
    paste_material(c, mat, (dx0, fy0 - 40, dx0 + door_w, base - 100), radius=0)
    d = ImageDraw.Draw(c)
    d.rectangle((dx0, fy0 - 40, dx0 + door_w, base - 100), outline=(20, 12, 10), width=8)
    glass(c, (dx0 + 34, fy0, dx0 + door_w - 34, fy0 + 330), t.interior, pr)
    d = ImageDraw.Draw(c)
    d.rectangle((dx0 + 34, fy0, dx0 + door_w - 34, fy0 + 330), outline=(20, 12, 10), width=6)
    d.rounded_rectangle((dx0 + 50, fy0 + 140, dx0 + door_w - 50, fy0 + 210), 10, fill=(40, 34, 30), outline=(250, 230, 190), width=4)
    neon_text(c, (dx0 + door_w // 2, fy0 + 175), "OPEN", font("black", 42), "#ff4d6d", glow_r=10)
    d = ImageDraw.Draw(c)
    d.ellipse((dx0 + door_w - 56, fy0 + 420, dx0 + door_w - 32, fy0 + 444), fill=(230, 190, 90), outline=(20, 12, 10), width=4)
    _ = door

    # base / kickplate + step
    d.rectangle((bx0 + 40, base - 100, bx1 - 40, base), fill=shade(trim, 0.7), outline=(20, 12, 10), width=7)
    d.rectangle((dx0 - 30, base - 40, dx0 + door_w + 30, base), fill=(150, 146, 140), outline=(20, 12, 10), width=6)

    # potted plants at the corners
    plant(c, bx0 + 40, base + 10, 230, pr, pot=t.extra.get("pot", "#b8643a"))
    plant(c, bx1 - 40, base + 10, 230, pr, pot=t.extra.get("pot", "#b8643a"))

    # sandwich board
    sbx = bx0 + 180
    d.polygon([(sbx, base - 150), (sbx + 150, base - 150), (sbx + 170, base + 10), (sbx - 20, base + 10)], fill=(46, 40, 38), outline=(20, 12, 10), width=6)
    painted_text(c, (sbx + 75, base - 95), t.extra.get("board_l1", "TODAY"), font("black", 30), "#ffe6a8")
    painted_text(c, (sbx + 75, base - 50), t.extra.get("board_l2", "SPECIAL"), font("black", 30), "#ffffff")

    # ---- per-theme set dressing ----
    if t.extra.get("blade"):
        # vertical blade sign on brackets, hanging off the right pilaster
        bx = bx1 + 20
        by0, by1 = top + 160, top + 760
        d.line([(bx1 - 40, by0 + 20), (bx + 70, by0 + 20)], fill=(30, 24, 24), width=10)
        d.line([(bx1 - 40, by1 - 20), (bx + 70, by1 - 20)], fill=(30, 24, 24), width=10)
        d.rounded_rectangle((bx, by0, bx + 120, by1), 26, fill=shade(accent, 0.8), outline=(20, 12, 16), width=8)
        d.rounded_rectangle((bx + 12, by0 + 12, bx + 108, by1 - 12), 18, fill=board)
        letters = t.extra["blade"]
        step = (by1 - by0 - 60) / len(letters)
        for i, ch in enumerate(letters):
            neon_text(c, (bx + 60, int(by0 + 50 + step * (i + 0.5))), ch, font("display", 74), t.extra.get("blade_neon", t.neon), glow_r=12)
        d = ImageDraw.Draw(c)
    if t.extra.get("lanterns"):
        # paper lanterns strung under the cornice
        y = top + 92
        d.line([(bx0 + 60, y), (bx1 - 60, y)], fill=(30, 20, 20), width=5)
        lan = Image.new("RGBA", c.size, (0, 0, 0, 0))
        for k in range(7):
            lx = bx0 + 120 + k * (bx1 - bx0 - 240) // 6
            ld = ImageDraw.Draw(lan)
            ld.ellipse((lx - 34, y + 10, lx + 34, y + 100), fill=(255, 120, 60, 255))
        glow(c, lan, 20, 0.9)
        for k in range(7):
            lx = bx0 + 120 + k * (bx1 - bx0 - 240) // 6
            d.ellipse((lx - 34, y + 10, lx + 34, y + 100), fill=(232, 56, 40), outline=(40, 10, 10), width=5)
            for r in (0.35, 0.7):
                d.arc((lx - 34 * r, y + 10, lx + 34 * r, y + 100), 270, 90, fill=(255, 170, 110), width=3)
            d.rectangle((lx - 16, y + 4, lx + 16, y + 16), fill=(30, 20, 20))
            d.rectangle((lx - 16, y + 96, lx + 16, y + 108), fill=(30, 20, 20))
            d.line([(lx, y + 108), (lx, y + 130)], fill=(240, 200, 80), width=4)
    if t.extra.get("rooftop_donut"):
        # a giant rooftop donut on struts, the classic LA landmark move
        cx, cy, r = (bx0 + bx1) // 2, top - 250, 210
        d.rectangle((cx - 120, cy + 120, cx - 100, top - 40), fill=(80, 80, 90), outline=(20, 12, 16), width=5)
        d.rectangle((cx + 100, cy + 120, cx + 120, top - 40), fill=(80, 80, 90), outline=(20, 12, 16), width=5)
        donut = Image.new("RGBA", c.size, (0, 0, 0, 0))
        icon_donut(donut, cx, cy, r)
        c.alpha_composite(donut)
        outline_layer(c, donut, 4, "#1a0f14")
        d = ImageDraw.Draw(c)
    if t.extra.get("ropes"):
        # velvet rope stanchions in front of the door
        for k, px in enumerate(((bx0 + bx1) // 2 - 250, (bx0 + bx1) // 2 + 250)):
            d.rectangle((px - 8, base - 170, px + 8, base - 10), fill=(214, 176, 80), outline=(30, 20, 10), width=4)
            d.ellipse((px - 18, base - 190, px + 18, base - 154), fill=(240, 206, 110), outline=(30, 20, 10), width=4)
            d.ellipse((px - 40, base - 20, px + 40, base + 4), fill=(200, 160, 70), outline=(30, 20, 10), width=4)
        d.arc(((bx0 + bx1) // 2 - 250, base - 230, (bx0 + bx1) // 2 + 250, base - 50), 20, 160, fill=(150, 20, 50), width=22)
        d.arc(((bx0 + bx1) // 2 - 250, base - 230, (bx0 + bx1) // 2 + 250, base - 50), 30, 150, fill=(210, 60, 100), width=6)

    return finish(c, outline_px=8)


THEMES = [
    Theme("code-starlight-donuts", "STARLIGHT", "DONUTS · COFFEE", "stucco", "#f2a7b9", "#f6e7d2", "#e0567f", "#ff6fb0",
          ("#ff8fb3", "#fff1e6"), "#ffcf8a", "star", 11, door="#7a3b52",
          extra={"decal_l": "HOT & FRESH", "decal_r": "OPEN 24H", "board": "#2a1830", "board_l1": "DOZEN", "board_l2": "$12", "goods": "donuts", "sign": "arch", "rooftop_donut": True, "tube": "#ffe3f0"}),
    Theme("code-midnight-ramen", "MIDNIGHT", "RAMEN · IZAKAYA", "stucco", "#c84638", "#2b2326", "#e8b04a", "#ffb547",
          ("#1f1b24", "#d93a3a"), "#ffb36b", "ramen", 23, door="#3a2a24",
          extra={"decal_l": "TONKOTSU", "decal_r": "SAKE BAR", "board": "#120e14", "frame": "#2a1c16", "board_l1": "LATE", "board_l2": "NIGHT", "goods": "bowls", "lanterns": True, "blade": "RAMEN", "blade_neon": "#ff5a4a", "tube": "#fff0d0"}),
    Theme("code-silver-screen-comics", "SILVER SCREEN", "COMICS · COLLECTIBLES", "brick", "#3e7f8f", "#e8dcc4", "#2b4c7e", "#62d4ff",
          ("#f2c14e", "#2b4c7e"), "#ffd29a", "comic", 37, door="#284a6b",
          extra={"decal_l": "NEW ISSUES", "decal_r": "TRADE-INS", "board": "#141a2a", "board_l1": "FREE", "board_l2": "COMIC DAY", "goods": "comics", "blade": "HEROES", "blade_neon": "#ffd23a", "tube": "#e8fbff"}),
    Theme("code-velvet-rope", "VELVET ROPE", "LOUNGE · LIVE JAZZ", "brick", "#5a2f5e", "#d9c08a", "#8a2b6e", "#7cf6ff",
          ("#2a1630", "#b23a8a"), "#ff9f7a", "martini", 49, door="#3b1d3f",
          extra={"decal_l": "COCKTAILS", "decal_r": "LIVE MUSIC", "board": "#120a16", "frame": "#2a1426", "board_l1": "JAZZ", "board_l2": "9PM", "goods": "bottles", "sign": "arch", "ropes": True, "tube": "#e6feff"}),
]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    made = []
    for t in THEMES:
        img = crop_to_content(downsample(build(t), SS), margin=6)
        path = OUT / f"{t.stem}.png"
        img.save(path, optimize=True)
        made.append((t.stem, img))
        print(f"{path.name}: {img.size[0]}x{img.size[1]} aspect {img.size[0] / img.size[1]:.3f}")
    if "--preview" in sys.argv:
        h = 420
        row = [im.resize((int(im.width * h / im.height), h)) for _, im in made]
        sheet = Image.new("RGBA", (sum(r.width for r in row) + 12 * len(row), h + 20), (40, 40, 50, 255))
        x = 6
        for r in row:
            sheet.alpha_composite(r, (x, 10))
            x += r.width + 12
        sheet.convert("RGB").save("/tmp/fxprev/storefronts.png")


if __name__ == "__main__":
    main()
