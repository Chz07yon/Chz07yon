/**
 * Shared SVG text-to-path converter using opentype.js and local OFL fonts
 * in assets/fonts-src/. Deduplicates unique glyphs in <defs> at a canonical
 * 100px unit grid (integer coordinates for crisp curves and compact size)
 * and places instances via scaled <g> + <use> elements. Zero <text> remains.
 */

const path = require("path");
const opentype = require("opentype.js");

const FONTS_DIR = path.resolve(__dirname, "..", "assets", "fonts-src");

const FONT_FILES = {
  "ibm-bold": "IBMPlexMono-Bold.ttf",
  "space-regular": "SpaceMono-Regular.ttf",
  "space-bold": "SpaceMono-Bold.ttf",
};

const fontCache = new Map();

function loadFont(fontKey) {
  if (!FONT_FILES[fontKey]) {
    throw new Error(`Unknown font key "${fontKey}". Expected one of: ${Object.keys(FONT_FILES).join(", ")}`);
  }
  if (!fontCache.has(fontKey)) {
    const fontPath = path.join(FONTS_DIR, FONT_FILES[fontKey]);
    fontCache.set(fontKey, opentype.loadSync(fontPath));
  }
  return fontCache.get(fontKey);
}

function measureTextWidth(text, { font = "space-regular", fontSize = 13, letterSpacing = 0 } = {}) {
  const f = loadFont(font);
  const glyphs = f.stringToGlyphs(text);
  const scale = fontSize / f.unitsPerEm;
  let width = 0;

  for (let i = 0; i < glyphs.length; i++) {
    width += glyphs[i].advanceWidth * scale;
    if (i < glyphs.length - 1) {
      width += f.getKerningValue(glyphs[i], glyphs[i + 1]) * scale;
      width += letterSpacing;
    }
  }
  return width;
}

function textToPathD(
  text,
  {
    font = "space-regular",
    x = 0,
    y = 0,
    fontSize = 13,
    letterSpacing = 0,
    anchor = "start",
    precision = 1,
  } = {},
) {
  const f = loadFont(font);
  const glyphs = f.stringToGlyphs(text);
  const scale = fontSize / f.unitsPerEm;
  const totalWidth = measureTextWidth(text, { font, fontSize, letterSpacing });

  let cursorX = x;
  if (anchor === "middle") cursorX = x - totalWidth / 2;
  else if (anchor === "end") cursorX = x - totalWidth;

  let d = "";
  for (let i = 0; i < glyphs.length; i++) {
    const glyph = glyphs[i];
    const gp = glyph.getPath(cursorX, y, fontSize);
    const seg = gp.toPathData(precision);
    if (seg) d += seg;

    cursorX += glyph.advanceWidth * scale;
    if (i < glyphs.length - 1) {
      cursorX += f.getKerningValue(glyph, glyphs[i + 1]) * scale;
      cursorX += letterSpacing;
    }
  }
  return { d, width: totalWidth };
}

function formatAttrs(attrs = {}) {
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join(" ");
}

function textToPathElement(text, options = {}, attrs = {}) {
  const { d } = textToPathD(text, options);
  const attrStr = formatAttrs(attrs);
  return `<path ${attrStr} d="${d}"/>`;
}

/**
 * Deduplicates glyph <path> definitions into <defs> at a canonical 100px
 * em-size (precision 0 -> ~0.12px at 12px text) and emits compact scaled <use>
 * references so repeated characters and sizes stay well below SVG limits.
 */
function createGlyphBank(idPrefix = "g") {
  const BASE_SIZE = 100;
  const defs = new Map();
  let counter = 0;

  function getGlyphId(fontKey, glyph) {
    const key = `${fontKey}:${glyph.index}`;
    if (defs.has(key)) return defs.get(key).id;

    const d = glyph.getPath(0, 0, BASE_SIZE).toPathData(0);
    if (!d) {
      defs.set(key, { id: null, d: "" });
      return null;
    }
    const id = `${idPrefix}${counter++}`;
    defs.set(key, { id, d });
    return id;
  }

  function addText(
    text,
    { font = "space-regular", x = 0, y = 0, fontSize = 13, letterSpacing = 0, anchor = "start" } = {},
    attrs = {},
  ) {
    const f = loadFont(font);
    const glyphs = f.stringToGlyphs(text);
    const baseScale = BASE_SIZE / f.unitsPerEm;
    const renderScale = fontSize / BASE_SIZE;
    const baseSpacing = letterSpacing / renderScale;
    const totalWidth = measureTextWidth(text, { font, fontSize, letterSpacing });

    let startX = x;
    if (anchor === "middle") startX = x - totalWidth / 2;
    else if (anchor === "end") startX = x - totalWidth;

    let baseCursorX = 0;
    const uses = [];
    for (let i = 0; i < glyphs.length; i++) {
      const glyph = glyphs[i];
      const id = getGlyphId(font, glyph);
      if (id) {
        const ux = Math.round(baseCursorX);
        uses.push(ux === 0 ? `<use xlink:href="#${id}"/>` : `<use xlink:href="#${id}" x="${ux}"/>`);
      }
      baseCursorX += glyph.advanceWidth * baseScale;
      if (i < glyphs.length - 1) {
        baseCursorX += f.getKerningValue(glyph, glyphs[i + 1]) * baseScale;
        baseCursorX += baseSpacing;
      }
    }

    const tx = Number(startX.toFixed(1));
    const ty = Number(y.toFixed(1));
    const sc = Number(renderScale.toFixed(4));
    const attrStr = formatAttrs(attrs);
    return `<g ${attrStr} transform="translate(${tx},${ty}) scale(${sc})">${uses.join("")}</g>`;
  }

  function addSpans(
    spans,
    { x = 0, y = 0, anchor = "start", defaultFont = "space-regular", defaultSize = 13, defaultSpacing = 0 } = {},
  ) {
    const measured = spans.map((sp) => {
      const font = sp.font || defaultFont;
      const fontSize = sp.fontSize || defaultSize;
      const letterSpacing = sp.letterSpacing !== undefined ? sp.letterSpacing : defaultSpacing;
      const width = measureTextWidth(sp.text, { font, fontSize, letterSpacing });
      return { ...sp, font, fontSize, letterSpacing, width };
    });

    const totalWidth = measured.reduce((sum, s) => sum + s.width, 0);
    let curX = x;
    if (anchor === "middle") curX = x - totalWidth / 2;
    else if (anchor === "end") curX = x - totalWidth;

    return measured
      .map((sp) => {
        const out = addText(
          sp.text,
          {
            font: sp.font,
            x: curX,
            y,
            fontSize: sp.fontSize,
            letterSpacing: sp.letterSpacing,
            anchor: "start",
          },
          { fill: sp.fill, ...(sp.attrs || {}) },
        );
        curX += sp.width;
        return out;
      })
      .join("\n  ");
  }

  function renderDefs() {
    const paths = [];
    for (const entry of defs.values()) {
      if (entry.id) {
        paths.push(`<path id="${entry.id}" d="${entry.d}"/>`);
      }
    }
    return paths.join("\n    ");
  }

  return { addText, addSpans, renderDefs };
}

module.exports = {
  loadFont,
  measureTextWidth,
  textToPathD,
  textToPathElement,
  createGlyphBank,
};
