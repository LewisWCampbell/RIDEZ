#!/usr/bin/env python3
"""One-shot PWA icon generator for RIDEZ.

Reads the source RIDEZ "R" logo PNG (kept in docs/assets/ so it's
not served as a public asset), auto-trims any solid-colour border
around the rounded-square icon, scrubs residual bleed at the corners,
then emits the three PNGs the manifest references:

  public/icons/icon-192.png         192 x 192, standard
  public/icons/icon-512.png         512 x 512, standard
  public/icons/icon-maskable.png    512 x 512, maskable purpose
                                    (Android adaptive icons)

For the maskable variant, the source is scaled down to ~80 % of the
canvas and centred — the outer 10 % on each side is the bleed area
that Android's icon mask can safely crop. The bleed is filled with
pure black so the cropped edge stays clean regardless of which mask
shape (circle, squircle, teardrop, …) the launcher chooses.

Run from the repo root:
    /tmp/ridez-icon-venv/bin/python scripts/generate-pwa-icons.py
(or any Python venv with Pillow installed).
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw


# Paths resolved relative to the repo root (this file's grandparent).
REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE = REPO_ROOT / 'docs' / 'assets' / 'icon-source-r.png'
OUT_DIR = REPO_ROOT / 'public' / 'icons'


def trim_brown_frame(im: Image.Image) -> Image.Image:
    """Crop the brown screenshot-frame bleed around the black
    rounded-square, then scrub the corners with a rounded-rect mask
    so any residual brown anti-aliasing is replaced with pure black.

    The row/column scan detects rows/columns whose average colour is
    "mostly black" and uses those as the inner bounding box. Falls
    back to a centred square crop if the heuristic produces a weird
    result (catches malformed sources).

    A subsequent rounded-rect mask compositing pass deals with the
    fact that at the four corners the rounded curve sweeps inward,
    so a row contains BOTH icon-content black AND frame brown,
    averaging dark enough to pass the "mostly black" test. Without
    the mask pass we'd be left with little brown crescents at each
    corner.
    """
    rgb = im.convert('RGB')
    w, h = rgb.size
    px = rgb.load()

    def is_mostly_black(line_pixels):
        # "Mostly black" = mean RGB sum below a threshold. The
        # black icon background is ~(20, 20, 20); the brown frame is
        # ~(140, 60, 50). Threshold of 90 cleanly separates them.
        return sum(sum(p[:3]) for p in line_pixels) / max(len(line_pixels), 1) < 90

    def row_pixels(y):
        return [px[x, y] for x in range(w)]

    def col_pixels(x):
        return [px[x, y] for y in range(h)]

    top = 0
    while top < h and not is_mostly_black(row_pixels(top)):
        top += 1
    bottom = h - 1
    while bottom > top and not is_mostly_black(row_pixels(bottom)):
        bottom -= 1
    left = 0
    while left < w and not is_mostly_black(col_pixels(left)):
        left += 1
    right = w - 1
    while right > left and not is_mostly_black(col_pixels(right)):
        right -= 1

    # Sanity check — if heuristic produced something weird, fall
    # back to a centred square crop on the shorter side.
    cropped_w = right - left
    cropped_h = bottom - top
    if cropped_w < 100 or cropped_h < 100:
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        right = left + side
        bottom = top + side

    print(
        f'  trim_brown_frame: input {w}x{h} -> crop '
        f'({left},{top})-({right},{bottom}) = {right-left}x{bottom-top}'
    )
    cropped = rgb.crop((left, top, right, bottom))

    # Force a square output — if the heuristic left a not-quite-
    # square crop, centre-crop the short side.
    cw, ch = cropped.size
    if cw != ch:
        side = min(cw, ch)
        cx = (cw - side) // 2
        cy = (ch - side) // 2
        cropped = cropped.crop((cx, cy, cx + side, cy + side))
        print(f'  trim_brown_frame: squared to {side}x{side}')

    # Corner scrub. 22 % radius matches typical iOS icon corner
    # rounding and reliably overshoots the source's rounded-square
    # radius by enough to eliminate any brown bleed at the corners.
    # The R glyph sits in the inner ~60 % of the canvas so the
    # mask never intrudes on the icon content.
    side = cropped.size[0]
    radius = int(side * 0.22)
    mask = Image.new('L', (side, side), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, side, side), radius=radius, fill=255)
    on_black = Image.new('RGB', (side, side), (0, 0, 0))
    on_black.paste(cropped, (0, 0), mask=mask)
    print(f'  trim_brown_frame: corner-scrubbed with rounded mask (radius={radius}px)')
    return on_black


def export_standard(square: Image.Image, size: int, out_path: Path) -> None:
    """Resize the square source to `size` x `size` and write as PNG."""
    out = square.resize((size, size), Image.LANCZOS)
    out.save(out_path, 'PNG', optimize=True)
    print(f'  wrote {out_path} ({size}x{size})')


def export_maskable(square: Image.Image, size: int, out_path: Path) -> None:
    """Maskable variant — scale the icon down to fit the safe zone
    (inner 80 % of the canvas) and fill the surrounding bleed with
    solid black, so any Android adaptive-icon launcher mask (circle,
    squircle, teardrop, whatever) crops cleanly into the bleed.

    Pure black for the bleed (NOT sampled from the source) so we
    don't accidentally inherit screenshot-frame residue if the
    upstream crop is imperfect.
    """
    safe_zone = 0.8
    inner = int(size * safe_zone)
    bleed_offset = (size - inner) // 2

    scaled = square.resize((inner, inner), Image.LANCZOS)

    bleed_color = (0, 0, 0)
    canvas = Image.new('RGB', (size, size), bleed_color)
    canvas.paste(scaled, (bleed_offset, bleed_offset))

    canvas.save(out_path, 'PNG', optimize=True)
    print(
        f'  wrote {out_path} ({size}x{size}, maskable, inner={inner}px, '
        f'bleed_bg={bleed_color})'
    )


def main() -> None:
    print(f'reading source: {SOURCE}')
    if not SOURCE.exists():
        raise SystemExit(f'source not found: {SOURCE}')
    src = Image.open(SOURCE)
    print(f'  source size: {src.size} mode: {src.mode}')

    square = trim_brown_frame(src)
    print(f'  square size after trim: {square.size}')

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    export_standard(square, 192, OUT_DIR / 'icon-192.png')
    export_standard(square, 512, OUT_DIR / 'icon-512.png')
    export_maskable(square, 512, OUT_DIR / 'icon-maskable.png')

    print('done.')


if __name__ == '__main__':
    main()
