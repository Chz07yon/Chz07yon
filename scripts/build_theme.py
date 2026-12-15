#!/usr/bin/env python3
"""
Renders themed SVG asset sets from assets/templates/*.svg using 5-step ramp
definitions in scripts/themes.json into dark (assets/red/, assets/cyan/) and
light (assets/red-light/, assets/cyan-light/) directories.

Only {{BG}}, {{FG}}, {{R12}}, {{R30}}, {{R55}}, {{R80}}, and {{R100}} tokens
are substituted so layout, text outlines, and division colours stay identical.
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
ALLOWED_TOKENS = {"{{BG}}", "{{FG}}", "{{R12}}", "{{R30}}", "{{R55}}", "{{R80}}", "{{R100}}"}


def load_theme_config() -> dict:
    return json.loads(THEMES_PATH.read_text(encoding="utf-8"))


def load_themes() -> dict[str, dict]:
    return load_theme_config()["themes"]


def render_template(raw: str, palette: dict, name: str) -> str:
    found_tokens = set(TOKEN_PATTERN.findall(raw))
    disallowed = found_tokens - ALLOWED_TOKENS
    if disallowed:
        raise ValueError(f"{name}: disallowed template token(s) {sorted(disallowed)}; only {sorted(ALLOWED_TOKENS)} allowed.")

    rendered = (
        raw.replace("{{BG}}", palette["bg"])
        .replace("{{FG}}", palette["fg"])
        .replace("{{R12}}", palette["r12"])
        .replace("{{R30}}", palette["r30"])
        .replace("{{R55}}", palette["r55"])
        .replace("{{R80}}", palette["r80"])
        .replace("{{R100}}", palette["r100"])
    )
    if re.search(r"<text\b", rendered, re.IGNORECASE):
        raise ValueError(f"{name}: <text> element found; all text must be outlined paths.")
    if "{{" in rendered or "}}" in rendered:
        raise ValueError(f"{name}: unresolved template token found after substitution.")
    ET.fromstring(rendered)
    return rendered


def _verify_pair(
    fname: str,
    tpl_elems: list[ET.Element],
    a_dir: Path,
    b_dir: Path,
    expected_pairs: set[tuple[str, str]],
    division_colors: set[str],
    label: str,
    check_division: bool = True,
) -> None:
    a_raw = (a_dir / fname).read_text(encoding="utf-8")
    b_raw = (b_dir / fname).read_text(encoding="utf-8")

    if re.search(r"<text\b", a_raw, re.IGNORECASE) or re.search(r"<text\b", b_raw, re.IGNORECASE):
        raise ValueError(f"{fname} ({label}): <text> element found in rendered output.")

    a_elems = list(ET.fromstring(a_raw).iter())
    b_elems = list(ET.fromstring(b_raw).iter())
    if not (len(tpl_elems) == len(a_elems) == len(b_elems)):
        raise ValueError(f"{fname} ({label}): XML element count mismatch.")

    for idx, (te, ae, be) in enumerate(zip(tpl_elems, a_elems, b_elems)):
        if not (te.tag == ae.tag == be.tag):
            raise ValueError(f"{fname} ({label}) element #{idx}: tag mismatch.")
        if (ae.text or "").strip() != (be.text or "").strip():
            raise ValueError(f"{fname} ({label}) element #{idx}: text content differs.")
        if set(ae.attrib.keys()) != set(be.attrib.keys()):
            raise ValueError(f"{fname} ({label}) element #{idx}: attribute keys differ.")

        for attr, a_val in ae.attrib.items():
            b_val = be.attrib[attr]
            t_val = te.attrib.get(attr, "")
            if a_val != b_val:
                if not any(tok in t_val for tok in ALLOWED_TOKENS):
                    raise ValueError(
                        f"{fname} ({label}) element #{idx} @{attr}: non-token difference ({a_val!r} vs {b_val!r})."
                    )
                if (a_val, b_val) not in expected_pairs:
                    raise ValueError(
                        f"{fname} ({label}) element #{idx} @{attr}: unexpected colour pair ({a_val!r} vs {b_val!r})."
                    )
            elif check_division and a_val in division_colors and any(tok in t_val for tok in ALLOWED_TOKENS):
                raise ValueError(
                    f"{fname} ({label}) element #{idx} @{attr}: division colour {a_val} must not use a theme token."
                )


def verify_theme_parity(config: dict | None = None) -> int:
    """Verify dark & light RED/CYAN sets differ only in approved palette tokens."""
    if config is None:
        config = load_theme_config()
    themes = config["themes"]
    constants = config.get("constants", {})
    red_dark = themes["red"]
    cyan_dark = themes["cyan"]
    red_light = red_dark["light"]
    cyan_light = cyan_dark["light"]

    keys = ("bg", "fg", "r12", "r30", "r55", "r80", "r100")
    dark_pairs = {(red_dark[k], cyan_dark[k]) for k in keys}
    light_pairs = {(red_light[k], cyan_light[k]) for k in keys}
    dark_to_light_red = {(red_dark[k], red_light[k]) for k in keys}

    division_colors = {
        c for c in (constants.get("divisionRed"), constants.get("divisionCyan")) if c
    }

    dirs = {
        "red": ASSETS_DIR / "red",
        "cyan": ASSETS_DIR / "cyan",
        "red-light": ASSETS_DIR / "red-light",
        "cyan-light": ASSETS_DIR / "cyan-light",
    }
    tpl_files = sorted(p.name for p in TEMPLATES_DIR.glob("*.svg"))
    for name, d in dirs.items():
        files = sorted(p.name for p in d.glob("*.svg"))
        if files != tpl_files:
            raise ValueError(f"Asset mismatch between templates ({len(tpl_files)}) and {name} ({len(files)}).")

    for fname in tpl_files:
        tpl_elems = list(ET.fromstring((TEMPLATES_DIR / fname).read_text(encoding="utf-8")).iter())
        _verify_pair(fname, tpl_elems, dirs["red"], dirs["cyan"], dark_pairs, division_colors, "red vs cyan dark", True)
        _verify_pair(fname, tpl_elems, dirs["red-light"], dirs["cyan-light"], light_pairs, division_colors, "red vs cyan light", True)
        _verify_pair(fname, tpl_elems, dirs["red"], dirs["red-light"], dark_to_light_red, division_colors, "dark vs light red", False)

    # Verify portrait-red.svg vs portrait-cyan.svg differ only in the 5 ramp colours
    pr = ASSETS_DIR / "portrait-red.svg"
    pc = ASSETS_DIR / "portrait-cyan.svg"
    if pr.exists() and pc.exists():
        pr_elems = list(ET.fromstring(pr.read_text(encoding="utf-8")).iter())
        pc_elems = list(ET.fromstring(pc.read_text(encoding="utf-8")).iter())
        if len(pr_elems) != len(pc_elems):
            raise ValueError("portrait-red.svg and portrait-cyan.svg element counts differ.")
        for idx, (re_el, ce_el) in enumerate(zip(pr_elems, pc_elems)):
            if re_el.tag != ce_el.tag or set(re_el.attrib.keys()) != set(ce_el.attrib.keys()):
                raise ValueError(f"portrait element #{idx} structure differs between red and cyan.")
            for attr, r_val in re_el.attrib.items():
                c_val = ce_el.attrib[attr]
                if r_val != c_val and attr != "aria-label" and (r_val, c_val) not in dark_pairs:
                    raise ValueError(
                        f"portrait element #{idx} @{attr}: unexpected colour pair ({r_val!r} vs {c_val!r})."
                    )

    return len(tpl_files)


def build_all(active_theme: str | None = None) -> None:
    config = load_theme_config()
    themes = config["themes"]
    templates = sorted(TEMPLATES_DIR.glob("*.svg"))
    if not templates:
        raise FileNotFoundError(f"No SVG templates found in {TEMPLATES_DIR}")

    tpl_names = {tpl.name for tpl in templates}
    targets = []
    for theme_key in ("red", "cyan"):
        targets.append((f"{theme_key}", themes[theme_key]))
        targets.append((f"{theme_key}-light", themes[theme_key]["light"]))

    for dir_name, palette in targets:
        out_dir = ASSETS_DIR / dir_name
        out_dir.mkdir(parents=True, exist_ok=True)
        for old_svg in out_dir.glob("*.svg"):
            if old_svg.name not in tpl_names:
                old_svg.unlink()
        for tpl in templates:
            raw = tpl.read_text(encoding="utf-8")
            svg = render_template(raw, palette, f"{dir_name}/{tpl.name}")
            (out_dir / tpl.name).write_text(svg, encoding="utf-8")

    verified_count = verify_theme_parity(config)
    print(f"Built and verified {verified_count} SVGs across dark and light RED/CYAN sets.")

    if active_theme:
        if active_theme not in themes:
            raise ValueError(f"Unknown active theme '{active_theme}'. Expected one of: {', '.join(themes)}")
        dark_src = ASSETS_DIR / active_theme
        light_src = ASSETS_DIR / f"{active_theme}-light"
        theme_dark_dir = ASSETS_DIR / "theme"
        theme_light_dir = ASSETS_DIR / "theme" / "light"
        theme_dark_dir.mkdir(parents=True, exist_ok=True)
        theme_light_dir.mkdir(parents=True, exist_ok=True)

        for old_svg in theme_dark_dir.glob("*.svg"):
            if old_svg.name not in tpl_names:
                old_svg.unlink()
        for old_svg in theme_light_dir.glob("*.svg"):
            if old_svg.name not in tpl_names:
                old_svg.unlink()

        for svg_file in sorted(dark_src.glob("*.svg")):
            shutil.copy2(svg_file, theme_dark_dir / svg_file.name)
        for svg_file in sorted(light_src.glob("*.svg")):
            shutil.copy2(svg_file, theme_light_dir / svg_file.name)
        print(f"Synced {active_theme} (dark + light) into assets/theme/.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build dark & light RED and CYAN SVG theme sets.")
    parser.add_argument("--active", choices=["red", "cyan"], default=None, help="Optional active theme to copy to assets/theme/")
    parser.add_argument("--verify", action="store_true", help="Verify parity across all dark & light RED/CYAN sets")
    args = parser.parse_args()
    if args.verify:
        count = verify_theme_parity()
        print(f"Verified parity across {count} SVGs in dark & light RED/CYAN sets.")
    else:
        build_all(active_theme=args.active)


if __name__ == "__main__":
    main()
