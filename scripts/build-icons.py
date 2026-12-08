#!/usr/bin/env python3
"""Renders the PWA icon set from a simple vector description (Pillow only)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

EMERALD_TOP = (18, 145, 132)
EMERALD_BOTTOM = (7, 75, 70)
GOLD = (224, 187, 122)
PAGE = (253, 248, 236)


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def render(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded-square background with a vertical gradient.
    inset = 0 if maskable else 0
    radius = int(s * (0.24 if not maskable else 0.5))
    bg = Image.new("RGB", (s, s))
    bg_draw = ImageDraw.Draw(bg)
    for y in range(s):
        bg_draw.line([(0, y), (s, y)], fill=lerp(EMERALD_TOP, EMERALD_BOTTOM, y / s))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([inset, inset, s - 1 - inset, s - 1 - inset], radius=radius, fill=255)
    img.paste(bg, (0, 0), mask)

    if maskable:
        # Keep the content inside the safe zone for maskable icons.
        pad = int(s * 0.14)
        content = img.crop((pad, pad, s - pad, s - pad))
        canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        # Extend the gradient edge-to-edge behind the safe zone.
        edge = Image.new("RGB", (s, s))
        edge_draw = ImageDraw.Draw(edge)
        for y in range(s):
            edge_draw.line([(0, y), (s, y)], fill=lerp(EMERALD_TOP, EMERALD_BOTTOM, y / s))
        canvas.paste(edge, (0, 0))
        canvas.paste(content, (pad, pad), content)
        img = canvas
        draw = ImageDraw.Draw(img)

    # Eight-point star outline (two rotated squares).
    cx = cy = s / 2
    arm = s * 0.255 if maskable else s * 0.30
    width = max(2, int(s * 0.012))
    draw.rounded_rectangle(
        [cx - arm, cy - arm, cx + arm, cy + arm],
        radius=int(arm * 0.14),
        outline=GOLD + (190,),
        width=width,
    )
    rotated = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rotated)
    rdraw.rounded_rectangle(
        [cx - arm, cy - arm, cx + arm, cy + arm],
        radius=int(arm * 0.14),
        outline=GOLD + (190,),
        width=width,
    )
    rotated = rotated.rotate(45, center=(cx, cy), resample=Image.BICUBIC)
    img.alpha_composite(rotated)

    # Open book.
    bw = s * 0.27 if maskable else s * 0.32
    half_w = bw / 2
    top = cy + s * 0.03
    bottom = cy + s * 0.135
    left_page = [
        (cx - half_w, top + s * 0.012),
        (cx - half_w * 0.5, top - s * 0.008),
        (cx, top + s * 0.012),
        (cx, bottom + s * 0.012),
        (cx - half_w * 0.5, bottom - s * 0.012),
        (cx - half_w, bottom - s * 0.03),
    ]
    right_page = [(2 * cx - x, y) for x, y in left_page]
    draw.polygon(left_page, fill=PAGE + (250,))
    draw.polygon(right_page, fill=PAGE + (250,))
    draw.line(
        [(cx, top + s * 0.012), (cx, bottom + s * 0.012)],
        fill=(201, 154, 78, 235),
        width=max(2, int(s * 0.008)),
    )

    # Gold diamond above the book.
    d = s * 0.026
    draw.polygon([(cx, cy - s * 0.115 - d), (cx + d, cy - s * 0.115), (cx, cy - s * 0.115 + d), (cx - d, cy - s * 0.115)], fill=GOLD + (230,))

    return img.resize((size, size), Image.LANCZOS)


render(192).save(OUT / "icon-192.png")
render(512).save(OUT / "icon-512.png")
render(512, maskable=True).save(OUT / "icon-maskable-512.png")
render(180).save(OUT / "apple-touch-icon.png")
render(32).save(OUT / "favicon-32.png")
print("✓ icons written to public/icons")
