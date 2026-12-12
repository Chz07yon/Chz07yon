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


TOKEN_PATTERN = re.compile(r"\{\{[^}]+\}\}")
ALLOWED_TOKENS = {"{{ACCENT}}", "{{BORDER}}"}


def load_theme_config() -> dict:
    return json.loads(THEMES_PATH.read_text(encoding="utf-8"))


def load_themes() -> dict[str, dict]:
    return load_theme_config()["themes"]


def render_template(raw: str, accent: str, border: str, name: str) -> str:
    found_tokens = set(TOKEN_PATTERN.findall(raw))
    disallowed = found_tokens - ALLOWED_TOKENS
    if disallowed:
        raise ValueError(f"{name}: disallowed template token(s) {sorted(disallowed)}; only {{ACCENT}} and {{BORDER}} may vary.")

    rendered = raw.replace("{{ACCENT}}", accent).replace("{{BORDER}}", border)
    if re.search(r"<text\b", rendered, re.IGNORECASE):
        raise ValueError(f"{name}: <text> element found; all text must be outlined paths.")
    if "{{" in rendered or "}}" in rendered:
        raise ValueError(f"{name}: unresolved template token found after substitution.")
    ET.fromstring(rendered)
    return rendered


def verify_theme_parity(config: dict | None = None) -> int:
    """Verify assets/red and assets/cyan differ only in {{ACCENT}} and {{BORDER}}."""
    if config is None:
        config = load_theme_config()
    themes = config["themes"]
    constants = config.get("constants", {})
    red_theme = themes["red"]
    cyan_theme = themes["cyan"]

    expected_pairs = {
        (red_theme["accent"], cyan_theme["accent"]),
        (red_theme["border"], cyan_theme["border"]),
    }
    division_colors = {
        c for c in (constants.get("divisionRed"), constants.get("divisionCyan")) if c
    }

    red_dir = ASSETS_DIR / "red"
    cyan_dir = ASSETS_DIR / "cyan"
    red_files = sorted(p.name for p in red_dir.glob("*.svg"))
    cyan_files = sorted(p.name for p in cyan_dir.glob("*.svg"))
    tpl_files = sorted(p.name for p in TEMPLATES_DIR.glob("*.svg"))

    if red_files != cyan_files or red_files != tpl_files:
        raise ValueError(
            f"Asset mismatch across templates ({len(tpl_files)}), red ({len(red_files)}), and cyan ({len(cyan_files)})."
        )

    for fname in red_files:
        tpl_raw = (TEMPLATES_DIR / fname).read_text(encoding="utf-8")
        red_raw = (red_dir / fname).read_text(encoding="utf-8")
        cyan_raw = (cyan_dir / fname).read_text(encoding="utf-8")

        if re.search(r"<text\b", red_raw, re.IGNORECASE) or re.search(r"<text\b", cyan_raw, re.IGNORECASE):
            raise ValueError(f"{fname}: <text> element found in rendered output.")

        tpl_root = ET.fromstring(tpl_raw)
        red_root = ET.fromstring(red_raw)
        cyan_root = ET.fromstring(cyan_raw)

        tpl_elems = list(tpl_root.iter())
        red_elems = list(red_root.iter())
        cyan_elems = list(cyan_root.iter())
        if not (len(tpl_elems) == len(red_elems) == len(cyan_elems)):
            raise ValueError(f"{fname}: XML element count mismatch between template, red, and cyan.")

        for idx, (te, re_el, ce_el) in enumerate(zip(tpl_elems, red_elems, cyan_elems)):
            if not (te.tag == re_el.tag == ce_el.tag):
                raise ValueError(f"{fname} element #{idx}: tag mismatch ({te.tag}, {re_el.tag}, {ce_el.tag}).")
            if (re_el.text or "").strip() != (ce_el.text or "").strip():
                raise ValueError(f"{fname} element #{idx}: text content differs between red and cyan.")
            if set(re_el.attrib.keys()) != set(ce_el.attrib.keys()):
                raise ValueError(f"{fname} element #{idx}: attribute keys differ between red and cyan.")

            for attr, r_val in re_el.attrib.items():
                c_val = ce_el.attrib[attr]
                t_val = te.attrib.get(attr, "")
                if r_val != c_val:
                    if "{{ACCENT}}" not in t_val and "{{BORDER}}" not in t_val:
                        raise ValueError(
                            f"{fname} element #{idx} @{attr}: non-token difference ({r_val!r} vs {c_val!r})."
                        )
                    if (r_val, c_val) not in expected_pairs:
                        raise ValueError(
                            f"{fname} element #{idx} @{attr}: unexpected colour pair ({r_val!r} vs {c_val!r})."
                        )
                elif r_val in division_colors and ("{{ACCENT}}" in t_val or "{{BORDER}}" in t_val):
                    raise ValueError(
                        f"{fname} element #{idx} @{attr}: division colour {r_val} must not use a theme token."
                    )

    return len(red_files)


def build_all(active_theme: str | None = None) -> None:
    config = load_theme_config()
    themes = config["themes"]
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

    verified_count = verify_theme_parity(config)
    print(f"Built and verified {verified_count} SVGs each into assets/red/ and assets/cyan/ (only {{{{ACCENT}}}} and {{{{BORDER}}}} differ).")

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
    parser.add_argument("--verify", action="store_true", help="Verify assets/red and assets/cyan parity without rebuilding")
    args = parser.parse_args()
    if args.verify:
        count = verify_theme_parity()
        print(f"Verified parity across {count} SVGs in assets/red/ and assets/cyan/.")
    else:
        build_all(active_theme=args.active)


if __name__ == "__main__":
    main()
