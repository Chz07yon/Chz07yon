#!/usr/bin/env python3
"""
Renders themed SVG asset sets from assets/templates/*.svg using token
definitions in scripts/themes.json into assets/red/ and assets/cyan/.

Only {{ACCENT}} and {{BORDER}} tokens are substituted so layout, text
outlines, and all constant colours remain identical between themes.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THEMES_PATH = ROOT / "scripts" / "themes.json"
TEMPLATES_DIR = ROOT / "assets" / "templates"
ASSETS_DIR = ROOT / "assets"


def load_themes() -> dict[str, dict]:
    data = json.loads(THEMES_PATH.read_text(encoding="utf-8"))
    return data["themes"]


def render_template(raw: str, accent: str, border: str, name: str) -> str:
    rendered = raw.replace("{{ACCENT}}", accent).replace("{{BORDER}}", border)
    if re.search(r"<text\b", rendered, re.IGNORECASE):
        raise ValueError(f"{name}: <text> element found; all text must be outlined paths.")
    if "{{" in rendered or "}}" in rendered:
        raise ValueError(f"{name}: unresolved template token found after substitution.")
    ET.fromstring(rendered)
    return rendered


def build_all(active_theme: str | None = None) -> None:
    themes = load_themes()
    templates = sorted(TEMPLATES_DIR.glob("*.svg"))
    if not templates:
        raise FileNotFoundError(f"No SVG templates found in {TEMPLATES_DIR}")

    for theme_key in ("red", "cyan"):
        theme = themes[theme_key]
        out_dir = ASSETS_DIR / theme_key
        out_dir.mkdir(parents=True, exist_ok=True)
        for tpl in templates:
            raw = tpl.read_text(encoding="utf-8")
            svg = render_template(raw, theme["accent"], theme["border"], f"{theme_key}/{tpl.name}")
            (out_dir / tpl.name).write_text(svg, encoding="utf-8")

    print(f"Built {len(templates)} SVGs each into assets/red/ and assets/cyan/.")

    if active_theme:
        if active_theme not in themes:
            raise ValueError(f"Unknown active theme '{active_theme}'. Expected one of: {', '.join(themes)}")
        src_dir = ASSETS_DIR / active_theme
        theme_dir = ASSETS_DIR / "theme"
        theme_dir.mkdir(parents=True, exist_ok=True)
        for svg_file in sorted(src_dir.glob("*.svg")):
            shutil.copy2(svg_file, theme_dir / svg_file.name)
        print(f"Synced {active_theme} theme into assets/theme/.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build RED and CYAN SVG theme sets.")
    parser.add_argument("--active", choices=["red", "cyan"], default=None, help="Optional active theme to copy to assets/theme/")
    args = parser.parse_args()
    build_all(active_theme=args.active)


if __name__ == "__main__":
    main()
