#!/usr/bin/env python3
"""
One-time portrait-to-LED converter for Chz07yon/Chz07yon.

Reads a local portrait photo (outside the repo, NEVER committed), crops to the
face region (center-upper 48:56 portrait box or explicit --crop), boosts contrast,
downsamples to 48x56 cells, maps brightness to the 5-step accent ramp (12%, 30%,
55%, 80%, 100%), and renders rounded-square LED <rect> cells into:
  - assets/portrait-red.svg
  - assets/portrait-cyan.svg
  - scripts/portrait-matrix.json (48x56 integer grid 0..4 consumed by header.svg)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from PIL import Image, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent.parent
THEMES_PATH = ROOT / "scripts" / "themes.json"

COLS = 48
ROWS = 56
CELL_SIZE = 3.2
CELL_PITCH = 4.0
CELL_RX = 0.7

# Fallback if scripts/themes.json hasn't been migrated to 5-step ramps yet
DEFAULT_RAMPS = {
    "red": ["#280C0B", "#4F0A09", "#840706", "#B90404", "#E30202"],
    "cyan": ["#101F1E", "#11393A", "#135E61", "#158387", "#17A1A6"],
}


def load_ramps() -> dict[str, list[str]]:
    if THEMES_PATH.exists():
        data = json.loads(THEMES_PATH.read_text(encoding="utf-8"))
        themes = data.get("themes", {})
        if "red" in themes and "ramp" in themes["red"] and "cyan" in themes and "ramp" in themes["cyan"]:
            return {
                "red": themes["red"]["ramp"],
                "cyan": themes["cyan"]["ramp"],
            }
    return DEFAULT_RAMPS


def crop_to_face_region(img: Image.Image, crop_arg: str | None) -> Image.Image:
    w, h = img.size
    if crop_arg:
        parts = [float(x.strip()) for x in crop_arg.split(",")]
        if len(parts) != 4:
            raise ValueError("--crop must have 4 comma-separated floats: x1,y1,x2,y2 (normalized 0..1)")
        x1, y1, x2, y2 = parts
        return img.crop((int(x1 * w), int(y1 * h), int(x2 * w), int(y2 * h)))

    target_ratio = COLS / ROWS  # 48 / 56 = 6 / 7
    if w / h > target_ratio:
        crop_h = int(h * 0.74)
        crop_w = int(round(crop_h * target_ratio))
    else:
        crop_w = int(w * 0.74)
        crop_h = int(round(crop_w / target_ratio))

    left = max(0, (w - crop_w) // 2)
    # Tight headshot framing biased near top
    top = max(0, int((h - crop_h) * 0.04))
    return img.crop((left, top, left + crop_w, top + crop_h))


def quantize_portrait(
    photo_path: Path,
    contrast: float = 1.45,
    gamma: float = 1.0,
    crop_arg: str | None = None,
) -> list[list[int]]:
    if not photo_path.exists():
        raise FileNotFoundError(f"Photo not found: {photo_path}")

    with Image.open(photo_path) as raw:
        img = ImageOps.exif_transpose(raw).convert("L")
        cropped = crop_to_face_region(img, crop_arg)
        boosted = ImageOps.autocontrast(cropped, cutoff=2)
        if contrast != 1.0:
            boosted = ImageEnhance.Contrast(boosted).enhance(contrast)
        small = boosted.resize((COLS, ROWS), Image.Resampling.LANCZOS)

        matrix: list[list[int]] = []
        pixels = small.load()
        for r in range(ROWS):
            row: list[int] = []
            for c in range(COLS):
                norm = pixels[c, r] / 255.0
                if gamma != 1.0:
                    norm = pow(norm, gamma)
                # Map brightness cleanly onto 5 ramp steps (0..4)
                if norm < 0.28:
                    lvl = 0
                elif norm < 0.45:
                    lvl = 1
                elif norm < 0.64:
                    lvl = 2
                elif norm < 0.82:
                    lvl = 3
                else:
                    lvl = 4
                row.append(lvl)
            matrix.append(row)
        return matrix


def render_portrait_svg(matrix: list[list[int]], ramp: list[str], label: str) -> str:
    pad = 8
    pitch = int(CELL_PITCH)
    grid_w = int((COLS - 1) * pitch + CELL_SIZE + 0.99)
    grid_h = int((ROWS - 1) * pitch + CELL_SIZE + 0.99)
    width = grid_w + pad * 2
    height = grid_h + pad * 2

    # Use unit grid coordinates (0..47 x 0..55) scaled by pitch so coordinates stay 1-2 digits
    unit_size = round(CELL_SIZE / pitch, 3)
    unit_rx = round(CELL_RX / pitch, 3)
    layers = [f'  <rect x="{pad}" y="{pad}" width="{grid_w}" height="{grid_h}" fill="url(#led12)"/>']
    for lvl in range(1, 5):
        row_chunks: list[str] = []
        for r, row in enumerate(matrix):
            xs = [c for c, val in enumerate(row) if val == lvl]
            if not xs:
                continue
            if len(xs) >= 4:
                uses = "".join(f'<use href="#p" x="{c}"/>' for c in xs)
                row_chunks.append(f'<g transform="translate(0,{r})">{uses}</g>')
            else:
                for c in xs:
                    row_chunks.append(f'<use href="#p" x="{c}" y="{r}"/>')
        if row_chunks:
            layers.append(f'  <g transform="translate({pad},{pad}) scale({pitch})" fill="{ramp[lvl]}">' + "".join(row_chunks) + "</g>")

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
        f'role="img" aria-label="Chz07yon dot-matrix portrait ({label})">\n'
        f'  <defs>\n'
        f'    <rect id="p" width="{unit_size}" height="{unit_size}" rx="{unit_rx}"/>\n'
        f'    <pattern id="led12" x="{pad}" y="{pad}" width="{pitch}" height="{pitch}" patternUnits="userSpaceOnUse">\n'
        f'      <rect width="{CELL_SIZE}" height="{CELL_SIZE}" rx="{CELL_RX}" fill="{ramp[0]}"/>\n'
        f'    </pattern>\n'
        f'  </defs>\n'
        f'  <rect width="{width}" height="{height}" fill="#0F0D0C"/>\n'
        + "\n".join(layers)
        + "\n</svg>\n"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert a local portrait photo to 48x56 dot-matrix LED SVGs.")
    parser.add_argument("photo", type=Path, help="Path to local portrait photo (outside repo, never committed)")
    parser.add_argument("--out-dir", type=Path, default=ROOT / "assets", help="Output directory for portrait-red.svg / portrait-cyan.svg")
    parser.add_argument("--contrast", type=float, default=1.45, help="Contrast boost factor (default 1.45)")
    parser.add_argument("--gamma", type=float, default=1.0, help="Luminance gamma curve (default 1.0)")
    parser.add_argument("--crop", type=str, default=None, help="Optional normalized crop box x1,y1,x2,y2")
    args = parser.parse_args()

    matrix = quantize_portrait(args.photo, contrast=args.contrast, gamma=args.gamma, crop_arg=args.crop)
    ramps = load_ramps()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    red_path = args.out_dir / "portrait-red.svg"
    cyan_path = args.out_dir / "portrait-cyan.svg"
    matrix_path = ROOT / "scripts" / "portrait-matrix.json"

    red_path.write_text(render_portrait_svg(matrix, ramps["red"], "RED"), encoding="utf-8")
    cyan_path.write_text(render_portrait_svg(matrix, ramps["cyan"], "CYAN"), encoding="utf-8")
    matrix_path.write_text(
        json.dumps({"cols": COLS, "rows": ROWS, "matrix": matrix}, separators=(",", ":")),
        encoding="utf-8",
    )

    print(f"Wrote {red_path} ({red_path.stat().st_size} bytes)")
    print(f"Wrote {cyan_path} ({cyan_path.stat().st_size} bytes)")
    print(f"Wrote {matrix_path} ({matrix_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
