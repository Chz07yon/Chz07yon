#!/usr/bin/env node
/**
 * Generates all static and animated local SVG assets in assets/
 * with all text converted to SVG <path> outlines using IBM Plex Mono Bold
 * and Space Mono Regular/Bold from assets/fonts-src/.
 *
 * Ensures zero <text> elements remain and every SVG stays well under 40 KB.
 */

const fs = require("fs");
const path = require("path");
const { textToPathElement, createGlyphBank, measureTextWidth } = require("./text-to-path");
const { renderDotMatrix } = require("./dot-matrix");

const PORTRAIT_MATRIX_PATH = path.resolve(__dirname, "portrait-matrix.json");

const ASSETS_DIR = path.resolve(__dirname, "..", "assets", "templates");
fs.mkdirSync(ASSETS_DIR, { recursive: true });

function writeSvg(filename, content) {
  if (/<text\b/i.test(content)) {
    throw new Error(`${filename} still contains a <text> element!`);
  }
  if (/<script\b|<foreignObject\b/i.test(content)) {
    throw new Error(`${filename} contains disallowed <script> or <foreignObject>!`);
  }
  const outPath = path.join(ASSETS_DIR, filename);
  fs.writeFileSync(outPath, content, "utf8");
  const bytes = Buffer.byteLength(content, "utf8");
  console.log(`${filename}: ${bytes} bytes`);
  if (bytes > 40 * 1024) {
    console.warn(`WARNING: ${filename} exceeds 40 KB (${bytes} bytes)`);
  }
}

function buildSectionBannerSvg(headingText, tagText) {
  const bank = createGlyphBank("bn");
  const headingPath = bank.addText(
    headingText,
    { font: "ibm-bold", x: 52, y: 42, fontSize: 25, letterSpacing: 2.8, anchor: "start" },
    { fill: "#EFE3CC" },
  );
  const tagPath = bank.addText(
    tagText,
    { font: "space-bold", x: 950, y: 37, fontSize: 12, letterSpacing: 1.3, anchor: "end" },
    { fill: "#D4A62A" },
  );

  // Measure approximate pill width around tag
  const tagW = Math.max(88, Math.round(tagText.length * 9.4 + 28));
  const pillX = 964 - tagW;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="66" viewBox="0 0 1000 66" role="img" aria-label="${headingText} — ${tagText}">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="1000" height="66" fill="#0F0D0C"/>
  <line x1="32" y1="6" x2="968" y2="6" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="32" y1="60" x2="968" y2="60" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="32" y="19" width="4" height="28" rx="1" fill="#D4A62A"/>
  ${headingPath}
  <rect x="${pillX}" y="19" width="${tagW}" height="26" rx="2" fill="#171211" stroke="{{BORDER}}" stroke-width="1"/>
  ${tagPath}
  <circle cx="964" cy="6" r="1.8" fill="#D4A62A"/>
  <circle cx="32" cy="60" r="1.8" fill="#D4A62A"/>
</svg>
`;
}

function buildDividerSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="28" viewBox="0 0 1000 28" role="img" aria-hidden="true">
  <!-- Self-contained Ink black background -->
  <rect width="1000" height="28" fill="#0F0D0C"/>

  <!-- Thin ruled lines -->
  <line x1="32" y1="14" x2="484" y2="14" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="516" y1="14" x2="968" y2="14" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="32" y1="11" x2="32" y2="17" stroke="#D4A62A" stroke-width="1"/>
  <line x1="968" y1="11" x2="968" y2="17" stroke="#D4A62A" stroke-width="1"/>

  <!-- Small brass registration mark -->
  <circle cx="500" cy="14" r="5" fill="none" stroke="#D4A62A" stroke-width="1"/>
  <line x1="490" y1="14" x2="510" y2="14" stroke="#D4A62A" stroke-width="1"/>
  <line x1="500" y1="4" x2="500" y2="24" stroke="#D4A62A" stroke-width="1"/>
  <circle cx="500" cy="14" r="1.5" fill="#D4A62A"/>
</svg>
`;
}

function buildPortraitCells(matrix, cols, rows) {
  const levels = [null, "{{R30}}", "{{R55}}", "{{R80}}", "{{R100}}"];
  const groups = ["", "", "", "", ""];

  for (let r = 0; r < rows; r += 1) {
    const row = matrix[r];
    const runs = [null, [], [], [], []];
    let c = 0;
    while (c < cols) {
      const lvl = row[c];
      if (lvl === 0) {
        c += 1;
        continue;
      }
      let end = c + 1;
      while (end < cols && row[end] === lvl) {
        end += 1;
      }
      let len = end - c;
      let cur = c;
      while (len > 0) {
        if (len >= 8) {
          runs[lvl].push([8, cur]);
          cur += 8;
          len -= 8;
        } else if (len >= 4) {
          runs[lvl].push([4, cur]);
          cur += 4;
          len -= 4;
        } else if (len >= 2) {
          runs[lvl].push([2, cur]);
          cur += 2;
          len -= 2;
        } else {
          runs[lvl].push([1, cur]);
          cur += 1;
          len -= 1;
        }
      }
      c = end;
    }

    for (let lvl = 1; lvl <= 4; lvl += 1) {
      const items = runs[lvl];
      if (items.length === 0) continue;
      if (items.length >= 5) {
        groups[lvl] += `<g transform="translate(0,${r})">` + items.map(([k, x]) => `<use href="#p${k}" x="${x}"/>`).join("") + `</g>`;
      } else {
        groups[lvl] += items.map(([k, x]) => `<use href="#p${k}" x="${x}" y="${r}"/>`).join("");
      }
    }
  }

  return levels
    .slice(1)
    .map((fill, idx) => `  <g transform="translate(16,16) scale(4)" fill="${fill}">${groups[idx + 1]}</g>`)
    .join("\n");
}

function buildHeaderSvg() {
  const portraitData = JSON.parse(fs.readFileSync(PORTRAIT_MATRIX_PATH, "utf8"));
  const { cols, rows, matrix } = portraitData;
  const portraitLayers = buildPortraitCells(matrix, cols, rows);

  // Build unit strips for 1/2/4/8 rounded-square LED cells (unit grid 1x1 -> scale(4) = 3.2px cell, 0.8px gap)
  const p1 = `<rect id="p1" width="0.8" height="0.8" rx="0.175"/>`;
  const p2 = `<g id="p2">${[0, 1].map((i) => `<rect x="${i}" width="0.8" height="0.8" rx="0.175"/>`).join("")}</g>`;
  const p4 = `<g id="p4">${[0, 1, 2, 3].map((i) => `<rect x="${i}" width="0.8" height="0.8" rx="0.175"/>`).join("")}</g>`;
  const p8 = `<g id="p8">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="${i}" width="0.8" height="0.8" rx="0.175"/>`).join("")}</g>`;

  const dm = renderDotMatrix({
    text: "CHRIS",
    x: 244,
    y: 34,
    cellSize: 12.0,
    pitch: 15.2,
    rx: 2.5,
    onFill: "#EFE3CC",
    offFill: "{{R12}}",
    gapCols: 1,
    padCols: 1,
    padRows: 1,
    patternId: "hd-dm12",
    unitId: "hd-dc",
  });

  const bank = createGlyphBank("hg");
  const subtitlePaths = bank.addSpans(
    [
      { text: "ECE \u00B7 EMBEDDED \u00B7 CREATIVE STUDIO \u00B7 THE ", fill: "#EFE3CC" },
      { text: "RED", fill: "#E30202", font: "space-bold" },
      { text: " STUDIOS", fill: "#EFE3CC" },
    ],
    { x: 258, y: 210, anchor: "start", defaultFont: "space-regular", defaultSize: 13.4, defaultSpacing: 0.35 },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="256" viewBox="0 0 760 256" role="img" aria-label="CHRIS — ECE · EMBEDDED · CREATIVE STUDIO · THE RED STUDIOS">
  <defs>
    ${p1}
    ${p2}
    ${p4}
    ${p8}
    <pattern id="hd-led12" x="16" y="16" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="3.2" height="3.2" rx="0.7" fill="{{R12}}"/>
    </pattern>
    ${dm.defs}
    ${bank.renderDefs()}
  </defs>
  <rect width="760" height="256" fill="#0F0D0C"/>
  <rect x="16" y="16" width="192" height="224" fill="url(#hd-led12)"/>
${portraitLayers}
  ${dm.markup}
  <line x1="244" y1="186" x2="742" y2="186" stroke="{{R30}}" stroke-width="1"/>
  <rect x="244" y="202" width="6" height="6" fill="{{R100}}"/>
  ${subtitlePaths}
</svg>
`;
}

const SOCIAL_ICONS = {
  instagram: `<g transform="translate(0,0)" fill="none" stroke="#EFE3CC" stroke-width="1.35">
    <rect x="1.5" y="1.5" width="11" height="11" rx="3"/>
    <circle cx="7" cy="7" r="2.7"/>
    <circle cx="10.1" cy="3.9" r="0.75" fill="#EFE3CC" stroke="none"/>
  </g>`,
  linkedin: `<g transform="translate(0,0)" fill="#EFE3CC">
    <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="none" stroke="#EFE3CC" stroke-width="1.3"/>
    <rect x="3.9" y="5.7" width="1.45" height="4.4"/>
    <circle cx="4.62" cy="4.25" r="0.85"/>
    <path d="M 6.7 5.7 H 8.1 V 6.45 C 8.45 5.95 9.05 5.6 9.75 5.6 C 10.9 5.6 11.4 6.35 11.4 7.6 V 10.1 H 9.95 V 7.85 C 9.95 7.2 9.7 6.8 9.15 6.8 C 8.55 6.8 8.15 7.25 8.15 7.9 V 10.1 H 6.7 Z"/>
  </g>`,
  email: `<g transform="translate(0,0)" fill="none" stroke="#EFE3CC" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
    <rect x="1.2" y="2.6" width="11.6" height="8.8" rx="1.5"/>
    <path d="M 1.7 3.2 L 7 7.6 L 12.3 3.2"/>
  </g>`,
  github: `<path fill="#EFE3CC" fill-rule="evenodd" clip-rule="evenodd" transform="translate(0.5,0.5) scale(0.5417)" d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.2-1.6-1.2-1.6-.98-.67.07-.66.07-.66 1.09.08 1.66 1.12 1.66 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.4 0-1.19.43-2.17 1.12-2.93-.11-.28-.49-1.39.11-2.89 0 0 .92-.3 3 1.12a10.4 10.4 0 0 1 5.46 0c2.08-1.42 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.74 1.12 2.93 0 4.2-2.55 5.12-4.98 5.39.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27z"/>`,
};

function buildButtonSvg(filename, iconKey, spans, ariaLabel) {
  const font = "space-bold";
  const fontSize = 11.2;
  const letterSpacing = 0.55;
  const fullText = spans.map((s) => s.text).join("");
  const textW = measureTextWidth(fullText, { font, fontSize, letterSpacing });
  const padX = 11;
  const iconW = 14;
  const gap = 7;
  const width = Math.ceil(padX * 2 + iconW + gap + textW);
  const height = 30;
  const iconY = 8;
  const textX = padX + iconW + gap;
  const textY = 19;

  const bank = createGlyphBank("bt");
  const labelPaths = bank.addSpans(spans, {
    x: textX,
    y: textY,
    anchor: "start",
    defaultFont: font,
    defaultSize: fontSize,
    defaultSpacing: letterSpacing,
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel}">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="${width}" height="${height}" fill="#0F0D0C"/>
  <g transform="translate(${padX},${iconY})">
    ${SOCIAL_ICONS[iconKey]}
  </g>
  ${labelPaths}
  <rect x="${padX}" y="25" width="4" height="4" fill="{{R100}}"/>
  <line x1="${padX + 6}" y1="27" x2="${width - padX}" y2="27" stroke="{{R30}}" stroke-width="1"/>
</svg>
`;
  writeSvg(filename, svg);
}

function buildAboutSvg() {
  const bank = createGlyphBank("ag");
  const titleBar = bank.addText(
    "chris@redstudios:~/about",
    { font: "space-regular", x: 380, y: 34, fontSize: 12.5, letterSpacing: 0.3, anchor: "middle" },
    { fill: "#8a8a8a" },
  );

  const rows = [
    { key: "NAME", spans: [{ text: "Chris", fill: "#EFE3CC" }] },
    { key: "ROLE", spans: [{ text: "ECE Undergraduate | Embedded + Web | Creative Studio Founder", fill: "#EFE3CC" }] },
    { key: "INSTITUTION", spans: [{ text: "Vidyavardhaka College of Engineering, Mysuru", fill: "#EFE3CC" }] },
    { key: "STATUS", spans: [{ text: "[ ONLINE ]", fill: "#EFE3CC" }], statusDot: true },
    { key: "HARDWARE", spans: [{ text: "Arduino \u00B7 ESP32 \u00B7 IR / LDR / Ultrasonic sensors", fill: "#EFE3CC" }] },
    {
      key: "STUDIO",
      spans: [
        { text: "THE ", fill: "#EFE3CC" },
        { text: "RED", fill: "#C0392B", font: "space-bold" },
        { text: " STUDIOS \u2192 ", fill: "#EFE3CC" },
        { text: "RED", fill: "#C0392B", font: "space-bold" },
        { text: " (photo/video) + ", fill: "#EFE3CC" },
        { text: "CYAN", fill: "#2A7F9E", font: "space-bold" },
        { text: " (digital design)", fill: "#EFE3CC" },
      ],
    },
    { key: "COMMUNITY", spans: [{ text: "Media Committee, ICYM Kokkada Parish", fill: "#EFE3CC" }] },
    { key: "MISSION", spans: [{ text: "Merging hardware, software and visual storytelling", fill: "#EFE3CC" }] },
  ];

  const keyX = 42;
  const colonX = 138;
  const valX = 154;
  const rowStep = 27;
  const startY = 78;

  const rowsSvg = rows
    .map((r, i) => {
      const y = startY + i * rowStep;
      const keyPath = bank.addText(
        r.key,
        { font: "space-bold", x: keyX, y, fontSize: 12.5, letterSpacing: 0.2, anchor: "start" },
        { fill: "#D4A62A" },
      );
      const sepPath = bank.addText(
        ":",
        { font: "space-bold", x: colonX, y, fontSize: 12.5, anchor: "start" },
        { fill: "#8a8a8a" },
      );
      const valPaths = bank.addSpans(r.spans, {
        x: valX,
        y,
        anchor: "start",
        defaultFont: "space-regular",
        defaultSize: 13,
        defaultSpacing: 0,
      });
      const dotSvg = r.statusDot
        ? `\n  <circle cx="246" cy="${y - 4}" r="4.5" fill="#5FB36B" fill-opacity="0.25" filter="url(#green-glow)"/>\n  <circle cx="246" cy="${y - 4}" r="3.4" fill="#5FB36B" filter="url(#green-glow)"/>`
        : "";
      return `  ${keyPath}\n  ${sepPath}\n  ${valPaths}${dotSvg}`;
    })
    .join("\n");

  const totalH = 312;
  const panelH = totalH - 32;
  const barY = totalH - 28;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="chris@redstudios:~/about — Chris profile terminal">
  <defs>
    <radialGradient id="term-aura" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="{{BORDER}}" stop-opacity="0.34"/>
      <stop offset="65%" stop-color="#1A1110" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="term-glass" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#171211" stop-opacity="0.80"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.88"/>
    </linearGradient>
    <linearGradient id="titlebar-fill" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#201513" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#15100F" stop-opacity="0.92"/>
    </linearGradient>
    <pattern id="term-grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="{{BORDER}}" stroke-width="0.5" stroke-opacity="0.18"/>
    </pattern>
    <filter id="gold-glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="green-glow" x="-80%" y="-80%" width="260%" height="260%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <rect width="760" height="${totalH}" fill="#0F0D0C"/>
  <rect width="760" height="${totalH}" fill="url(#term-aura)"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 10 36 L 10 10 L 36 10"/><path d="M 724 10 L 750 10 L 750 36"/>
    <path d="M 10 ${totalH - 36} L 10 ${totalH - 10} L 36 ${totalH - 10}"/><path d="M 724 ${totalH - 10} L 750 ${totalH - 10} L 750 ${totalH - 36}"/>
  </g>
  <g fill="none" stroke="#D4A62A" stroke-width="1" stroke-opacity="0.35">
    <path d="M 14 104 L 14 146 L 22 154"/><path d="M 746 104 L 746 146 L 738 154"/>
  </g>
  <g fill="#D4A62A" fill-opacity="0.5">
    <circle cx="14" cy="104" r="1.8"/><circle cx="746" cy="104" r="1.8"/>
  </g>

  <rect x="22" y="16" width="716" height="${panelH}" rx="6" fill="url(#term-glass)" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="22" y="16" width="716" height="${panelH}" rx="6" fill="url(#term-grid)" opacity="0.55"/>

  <path d="M 22 22 Q 22 16 28 16 L 732 16 Q 738 16 738 22 L 738 46 L 22 46 Z" fill="url(#titlebar-fill)"/>
  <line x1="22" y1="46" x2="738" y2="46" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="34" y1="17" x2="726" y2="17" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <circle cx="42" cy="31" r="4.8" fill="{{ACCENT}}"/>
  <circle cx="60" cy="31" r="4.8" fill="#D4A62A"/>
  <circle cx="78" cy="31" r="4.8" fill="#5FB36B"/>
  ${titleBar}

${rowsSvg}

  <line x1="44" y1="${barY}" x2="716" y2="${barY}" stroke="{{BORDER}}" stroke-width="1" stroke-opacity="0.55"/>
  <rect x="44" y="${barY - 1}" width="36" height="2" fill="{{ACCENT}}"/>
  <rect x="698" y="${barY - 1}" width="18" height="2" fill="#D4A62A"/>
</svg>
`;
}

function buildLanesSvg() {
  const bank = createGlyphBank("lg");
  const engHeading = bank.addText(
    "ENGINEER",
    { font: "ibm-bold", x: 56, y: 42, fontSize: 15, letterSpacing: 2.2, anchor: "start" },
    { fill: "#EFE3CC" },
  );
  const studioHeading = bank.addText(
    "STUDIO",
    { font: "ibm-bold", x: 56, y: 184, fontSize: 15, letterSpacing: 2.2, anchor: "start" },
    { fill: "#EFE3CC" },
  );

  const engPills = [
    { label: "Embedded systems", x: 44, y: 62, w: 150 },
    { label: "C", x: 204, y: 62, w: 36 },
    { label: "Python", x: 250, y: 62, w: 74 },
    { label: "MATLAB", x: 44, y: 95, w: 74 },
    { label: "IoT", x: 128, y: 95, w: 50 },
  ]
    .map(
      (p) =>
        `    <rect x="${p.x}" y="${p.y}" width="${p.w}" height="26" rx="3" fill="#D4A62A" fill-opacity="0.08" stroke="#D4A62A" stroke-opacity="0.48" stroke-width="1"/>\n    ${bank.addText(
          p.label,
          { font: "space-regular", x: p.x + p.w / 2, y: p.y + 17.5, fontSize: 12.7, anchor: "middle" },
          { fill: "#EFE3CC" },
        )}`,
    )
    .join("\n");

  const redPill = `    <rect x="44" y="206" width="158" height="26" rx="3" fill="#C0392B" fill-opacity="0.14" stroke="#C0392B" stroke-opacity="0.68" stroke-width="1"/>
    ${bank.addSpans(
      [
        { text: "RED", fill: "#C0392B", font: "space-bold" },
        { text: " (photo/video)", fill: "#EFE3CC" },
      ],
      { x: 123, y: 223.5, anchor: "middle", defaultFont: "space-regular", defaultSize: 12.7 },
    )}`;

  const cyanPill = `    <rect x="212" y="206" width="188" height="26" rx="3" fill="#2A7F9E" fill-opacity="0.16" stroke="#2A7F9E" stroke-opacity="0.72" stroke-width="1"/>
    ${bank.addSpans(
      [
        { text: "CYAN", fill: "#2A7F9E", font: "space-bold" },
        { text: " (digital design)", fill: "#EFE3CC" },
      ],
      { x: 306, y: 223.5, anchor: "middle", defaultFont: "space-regular", defaultSize: 12.7 },
    )}`;

  const aePill = `    <rect x="44" y="239" width="128" height="26" rx="3" fill="#C0392B" fill-opacity="0.12" stroke="#C0392B" stroke-opacity="0.58" stroke-width="1"/>
    ${bank.addText(
      "After Effects",
      { font: "space-regular", x: 108, y: 256.5, fontSize: 12.7, anchor: "middle" },
      { fill: "#EFE3CC" },
    )}`;

  const canvaPill = `    <rect x="182" y="239" width="66" height="26" rx="3" fill="#2A7F9E" fill-opacity="0.14" stroke="#2A7F9E" stroke-opacity="0.65" stroke-width="1"/>
    ${bank.addText(
      "Canva",
      { font: "space-regular", x: 215, y: 256.5, fontSize: 12.7, anchor: "middle" },
      { fill: "#EFE3CC" },
    )}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="288" viewBox="0 0 760 288" role="img" aria-label="Lanes — ENGINEER: Embedded systems, C, Python, MATLAB, IoT | STUDIO: RED (photo/video), CYAN (digital design), After Effects, Canva">
  <defs>
    <radialGradient id="gold-aura" cx="50%" cy="28%" r="48%">
      <stop offset="0%" stop-color="#D4A62A" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="red-aura" cx="50%" cy="74%" r="48%">
      <stop offset="0%" stop-color="{{ACCENT}}" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass-gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#19150E" stop-opacity="0.76"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.86"/>
    </linearGradient>
    <linearGradient id="glass-red" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1A1110" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.88"/>
    </linearGradient>
    <pattern id="lane-grid" width="20" height="20" patternUnits="userSpaceOnUse">
      <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#8a8a8a" stroke-width="0.4" stroke-opacity="0.10"/>
    </pattern>
    <filter id="glow-gold" x="-10%" y="-15%" width="120%" height="130%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.8" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="glow-red" x="-10%" y="-15%" width="120%" height="130%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <rect width="760" height="288" fill="#0F0D0C"/>
  <rect width="760" height="288" fill="url(#gold-aura)"/>
  <rect width="760" height="288" fill="url(#red-aura)"/>

  <line x1="36" y1="144" x2="724" y2="144" stroke="{{BORDER}}" stroke-width="1" stroke-opacity="0.55"/>
  <line x1="380" y1="136" x2="380" y2="152" stroke="#8a8a8a" stroke-width="1" stroke-opacity="0.5"/>
  <circle cx="380" cy="144" r="2.2" fill="#D4A62A"/>

  <g>
    <rect x="22" y="14" width="716" height="122" rx="4" fill="none" stroke="#D4A62A" stroke-opacity="0.24" stroke-width="1.5" filter="url(#glow-gold)"/>
    <rect x="22" y="14" width="716" height="122" rx="4" fill="url(#glass-gold)" stroke="{{BORDER}}" stroke-width="1"/>
    <rect x="22" y="14" width="716" height="122" rx="4" fill="url(#lane-grid)"/>
    <line x1="36" y1="15" x2="724" y2="15" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#glow-gold)">
      <path d="M 14 34 L 14 9 L 38 9"/><path d="M 722 9 L 746 9 L 746 34"/>
      <path d="M 14 118 L 14 141 L 38 141"/><path d="M 722 141 L 746 141 L 746 118"/>
    </g>
    <g fill="none" stroke="#D4A62A" stroke-opacity="0.4" stroke-width="1">
      <path d="M 590 120 L 672 120 L 686 108 L 718 108"/>
    </g>
    <circle cx="590" cy="120" r="1.8" fill="#D4A62A" fill-opacity="0.65"/>
    <circle cx="718" cy="108" r="1.8" fill="#D4A62A" fill-opacity="0.65"/>
    <rect x="44" y="27" width="3.5" height="18" rx="1" fill="#D4A62A" filter="url(#glow-gold)"/>
    ${engHeading}
    <line x1="44" y1="53" x2="716" y2="53" stroke="#D4A62A" stroke-opacity="0.28" stroke-width="1"/>
${engPills}
  </g>

  <g>
    <rect x="22" y="156" width="716" height="122" rx="4" fill="none" stroke="{{ACCENT}}" stroke-opacity="0.30" stroke-width="1.5" filter="url(#glow-red)"/>
    <rect x="22" y="156" width="716" height="122" rx="4" fill="url(#glass-red)" stroke="{{BORDER}}" stroke-width="1"/>
    <rect x="22" y="156" width="716" height="122" rx="4" fill="url(#lane-grid)"/>
    <line x1="36" y1="157" x2="724" y2="157" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <g fill="none" stroke="{{ACCENT}}" stroke-width="2" stroke-linecap="square" filter="url(#glow-red)">
      <path d="M 14 176 L 14 151 L 38 151"/><path d="M 722 151 L 746 151 L 746 176"/>
      <path d="M 14 260 L 14 283 L 38 283"/><path d="M 722 283 L 746 283 L 746 260"/>
    </g>
    <g fill="none" stroke="#2A7F9E" stroke-opacity="0.65" stroke-width="1">
      <path d="M 590 262 L 672 262 L 686 250 L 718 250"/>
    </g>
    <circle cx="590" cy="262" r="1.8" fill="#2A7F9E" fill-opacity="0.85"/>
    <circle cx="718" cy="250" r="1.8" fill="#2A7F9E" fill-opacity="0.85"/>
    <rect x="44" y="169" width="3.5" height="18" rx="1" fill="{{ACCENT}}" filter="url(#glow-red)"/>
    ${studioHeading}
    <line x1="44" y1="195" x2="716" y2="195" stroke="{{ACCENT}}" stroke-opacity="0.35" stroke-width="1"/>
${redPill}
${cyanPill}
${aePill}
${canvaPill}
  </g>
</svg>
`;
}

function buildProjectsFilmStripSvg() {
  const bank = createGlyphBank("pg");

  const width = 760;
  const frames = [
    {
      num: "01",
      title: [{ text: "Smart Disaster Monitoring System", fill: "#EFE3CC" }],
      desc: "distributed IoT early-warning platform",
    },
    {
      num: "02",
      title: [{ text: "VVCE Connect", fill: "#EFE3CC" }],
      desc: "campus intelligence platform",
    },
    {
      num: "03",
      title: [
        { text: "THE ", fill: "#EFE3CC" },
        { text: "RED", fill: "#C0392B" },
        { text: " STUDIOS website (RDX 3.0)", fill: "#EFE3CC" },
      ],
      desc: "studio portfolio site",
    },
  ];

  const frameH = 68;
  const frameGap = 10;
  const topY = 44;
  const totalFramesH = frames.length * frameH + (frames.length - 1) * frameGap;
  const stripBottomY = topY + totalFramesH + 8;
  const totalH = stripBottomY + 38;

  // Top & bottom 35mm sprocket holes across 760px strip
  const sprockets = [];
  for (let x = 34; x <= 714; x += 34) {
    sprockets.push(`<rect x="${x}" y="20" width="14" height="10" rx="2" fill="#0F0D0C" stroke="{{BORDER}}" stroke-width="1"/>`);
    sprockets.push(`<rect x="${x}" y="${stripBottomY + 6}" width="14" height="10" rx="2" fill="#0F0D0C" stroke="{{BORDER}}" stroke-width="1"/>`);
  }

  const framesSvg = frames
    .map((f, idx) => {
      const fy = topY + idx * (frameH + frameGap);
      const fx = 34;
      const fw = 692;
      const badgeX = fx + 14;
      const badgeY = fy + 12;
      const textX = fx + 68;

      const numBadge = `
    <rect x="${badgeX}" y="${badgeY}" width="40" height="24" rx="2" fill="#1D1612" stroke="#D4A62A" stroke-opacity="0.65" stroke-width="1"/>
    ${bank.addText(
      f.num,
      { font: "space-bold", x: badgeX + 20, y: badgeY + 16.5, fontSize: 12.7, letterSpacing: 0.6, anchor: "middle" },
      { fill: "#D4A62A" },
    )}`;

      const titleSvg = bank.addSpans(f.title, {
        x: textX,
        y: fy + 28,
        anchor: "start",
        defaultFont: "ibm-bold",
        defaultSize: 14.5,
        defaultSpacing: 0.2,
      });

      const descSvg = bank.addText(
        f.desc,
        { font: "space-regular", x: textX, y: fy + 51, fontSize: 12.7, anchor: "start" },
        { fill: "#EFE3CC", "fill-opacity": "0.82" },
      );

      const dividerLine =
        idx < frames.length - 1
          ? `\n  <line x1="22" y1="${fy + frameH + frameGap / 2}" x2="738" y2="${fy + frameH + frameGap / 2}" stroke="{{BORDER}}" stroke-width="1"/>`
          : "";

      return `  <g>
    <rect x="${fx}" y="${fy}" width="${fw}" height="${frameH}" rx="2" fill="#15110F" stroke="{{BORDER}}" stroke-width="1"/>
    ${numBadge}
    ${titleSvg}
    ${descSvg}
  </g>${dividerLine}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" role="img" aria-label="PROJECTS — 01 Smart Disaster Monitoring System, 02 VVCE Connect, 03 THE RED STUDIOS website (RDX 3.0)">
  <defs>
    <radialGradient id="film-aura" cx="50%" cy="50%" r="58%">
      <stop offset="0%" stop-color="{{BORDER}}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <filter id="gold-glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <rect width="${width}" height="${totalH}" fill="#0F0D0C"/>
  <rect width="${width}" height="${totalH}" fill="url(#film-aura)"/>

  <!-- Brass HUD corner brackets -->
  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 10 36 L 10 10 L 36 10"/><path d="M 724 10 L 750 10 L 750 36"/>
    <path d="M 10 ${totalH - 36} L 10 ${totalH - 10} L 36 ${totalH - 10}"/><path d="M 724 ${totalH - 10} L 750 ${totalH - 10} L 750 ${totalH - 36}"/>
  </g>

  <!-- Film strip body -->
  <rect x="22" y="14" width="716" height="${totalH - 28}" rx="3" fill="#120F0E" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="22" y1="38" x2="738" y2="38" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="22" y1="${stripBottomY}" x2="738" y2="${stripBottomY}" stroke="{{BORDER}}" stroke-width="1"/>

  <!-- Sprocket perforations -->
  <g>
    ${sprockets.join("\n    ")}
  </g>

  <!-- Film frames 01, 02, 03 -->
${framesSvg}
</svg>
`;
}

function buildHackathonsSvg() {
  const bank = createGlyphBank("kg");
  const headerPaths = bank.addSpans(
    [
      { text: "HACKATHON_LOG", fill: "#EFE3CC", font: "ibm-bold", fontSize: 14, letterSpacing: 1.0 },
      { text: " / ", fill: "#8a8a8a", font: "space-regular", fontSize: 12.7 },
      { text: "MISSION_HISTORY", fill: "#D4A62A", font: "space-bold", fontSize: 12.7, letterSpacing: 0.6 },
    ],
    { x: 54, y: 39, anchor: "start" },
  );

  const items = [
    { event: "Smart India Hackathon", desc: "Smart Disaster Monitoring System", chip: "SUBMISSION" },
    { event: "Karnataka Hardware Hackathon", desc: "AI Road Health Scanner", chip: "ENTRY" },
    { event: "Tech Nova NextGen Build-a-thon (VVCE)", desc: "smart drainage waste collection", chip: "ENTRY" },
    { event: "Sustain-IQ 24-hour hackathon", desc: "built the event clock/timer display", chip: "BUILT" },
  ];

  const rowH = 60;
  const startY = 66;
  const totalH = startY + items.length * rowH + 14;

  const rowsSvg = items
    .map((item, i) => {
      const topY = startY + i * rowH;
      const evY = topY + 18;
      const descY = topY + 38;
      const sepY = topY + rowH - 8;

      const evPath = bank.addText(
        item.event,
        { font: "space-bold", x: 52, y: evY, fontSize: 14, anchor: "start" },
        { fill: "#D4A62A" },
      );
      const descPath = bank.addText(
        item.desc,
        { font: "space-regular", x: 52, y: descY, fontSize: 12.7, anchor: "start" },
        { fill: "#EFE3CC" },
      );
      const chipPath = bank.addText(
        item.chip,
        { font: "space-bold", x: 665, y: evY, fontSize: 12.7, letterSpacing: 0.5, anchor: "middle" },
        { fill: "#EFE3CC" },
      );
      const sepLine =
        i < items.length - 1
          ? `\n  <line x1="38" y1="${sepY}" x2="722" y2="${sepY}" stroke="{{BORDER}}" stroke-opacity="0.7" stroke-width="1"/>`
          : "";
      return `  <g>
    <circle cx="40" cy="${evY - 4}" r="2.2" fill="#D4A62A"/>
    ${evPath}
    <rect x="608" y="${evY - 16}" width="114" height="23" rx="3" fill="{{ACCENT}}" fill-opacity="0.14" stroke="{{ACCENT}}" stroke-width="1"/>
    ${chipPath}
    ${descPath}
  </g>${sepLine}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="HACKATHON_LOG / MISSION_HISTORY">
  <defs>
    <radialGradient id="hack-aura" cx="50%" cy="52%" r="56%">
      <stop offset="0%" stop-color="{{BORDER}}" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hack-glass" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#171211" stop-opacity="0.80"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.88"/>
    </linearGradient>
    <pattern id="hack-grid" width="22" height="22" patternUnits="userSpaceOnUse">
      <path d="M 22 0 L 0 0 0 22" fill="none" stroke="{{BORDER}}" stroke-width="0.5" stroke-opacity="0.16"/>
    </pattern>
    <filter id="gold-glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="red-glow" x="-20%" y="-40%" width="140%" height="180%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <rect width="760" height="${totalH}" fill="#0F0D0C"/>
  <rect width="760" height="${totalH}" fill="url(#hack-aura)"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 10 36 L 10 10 L 36 10"/><path d="M 724 10 L 750 10 L 750 36"/>
    <path d="M 10 ${totalH - 36} L 10 ${totalH - 10} L 36 ${totalH - 10}"/><path d="M 724 ${totalH - 10} L 750 ${totalH - 10} L 750 ${totalH - 36}"/>
  </g>

  <rect x="22" y="16" width="716" height="${totalH - 32}" rx="4" fill="url(#hack-glass)" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="22" y="16" width="716" height="${totalH - 32}" rx="4" fill="url(#hack-grid)" opacity="0.55"/>
  <line x1="36" y1="17" x2="724" y2="17" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <path d="M 22 20 Q 22 16 26 16 L 734 16 Q 738 16 738 20 L 738 52 L 22 52 Z" fill="#181211" fill-opacity="0.92"/>
  <line x1="22" y1="52" x2="738" y2="52" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="38" y="30" width="7" height="7" rx="1" fill="{{ACCENT}}" filter="url(#red-glow)"/>
  ${headerPaths}
  <g fill="none" stroke="#D4A62A" stroke-opacity="0.55" stroke-width="1">
    <path d="M 640 34 L 684 34 L 694 26 L 718 26"/>
  </g>
  <circle cx="718" cy="26" r="2" fill="#D4A62A"/>

${rowsSvg}
</svg>
`;
}

function buildFooterSvg() {
  const bank = createGlyphBank("fg");
  const headingPath = bank.addText(
    "END_OF_TRANSMISSION",
    { font: "ibm-bold", x: 380, y: 50, fontSize: 15, letterSpacing: 3.0, anchor: "middle" },
    { fill: "#EFE3CC", filter: "url(#gold-glow)" },
  );

  const taglinePaths = bank.addSpans(
    [
      { text: "Built with hardware, code and a camera \u00B7 THE ", fill: "#EFE3CC" },
      { text: "RED", fill: "#C0392B", font: "space-bold" },
      { text: " STUDIOS", fill: "#EFE3CC" },
    ],
    { x: 380, y: 92, anchor: "middle", defaultFont: "space-regular", defaultSize: 12.5, defaultSpacing: 0.3 },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="128" viewBox="0 0 760 128" role="img" aria-label="END_OF_TRANSMISSION — Built with hardware, code and a camera · THE RED STUDIOS">
  <defs>
    <radialGradient id="footer-aura" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="{{BORDER}}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="footer-glass" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#171211" stop-opacity="0.74"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.88"/>
    </linearGradient>
    <linearGradient id="footer-line" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0F0D0C" stop-opacity="0"/>
      <stop offset="15%" stop-color="{{BORDER}}" stop-opacity="0.8"/>
      <stop offset="35%" stop-color="{{ACCENT}}" stop-opacity="1"/>
      <stop offset="50%" stop-color="#D4A62A" stop-opacity="1"/>
      <stop offset="65%" stop-color="{{ACCENT}}" stop-opacity="1"/>
      <stop offset="85%" stop-color="{{BORDER}}" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </linearGradient>
    <pattern id="maroon-circuit" width="120" height="80" patternUnits="userSpaceOnUse">
      <g fill="none" stroke="{{BORDER}}" stroke-opacity="0.32" stroke-width="1" stroke-linecap="round">
        <path d="M 0 20 L 32 20 L 44 32 L 82 32"/>
        <path d="M 60 0 L 60 16 L 72 28 L 120 28"/>
        <path d="M 18 80 L 18 56 L 30 44 L 68 44 L 80 56 L 104 56"/>
        <path d="M 96 0 L 96 14 L 108 26"/>
      </g>
      <g fill="{{BORDER}}" fill-opacity="0.4">
        <circle cx="82" cy="32" r="2"/><circle cx="18" cy="56" r="1.8"/>
        <circle cx="104" cy="56" r="2"/><circle cx="108" cy="26" r="1.8"/>
      </g>
    </pattern>
    <filter id="gold-glow" x="-20%" y="-30%" width="140%" height="160%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="line-glow" x="-5%" y="-200%" width="110%" height="500%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <rect width="760" height="128" fill="#0F0D0C"/>
  <rect width="760" height="128" fill="url(#maroon-circuit)"/>
  <rect width="760" height="128" fill="url(#footer-aura)"/>

  <rect x="22" y="14" width="716" height="100" rx="4" fill="url(#footer-glass)" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="36" y1="15" x2="724" y2="15" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 10 34 L 10 10 L 34 10"/><path d="M 726 10 L 750 10 L 750 34"/>
    <path d="M 10 94 L 10 118 L 34 118"/><path d="M 726 118 L 750 118 L 750 94"/>
  </g>

  ${headingPath}

  <line x1="140" y1="67" x2="620" y2="67" stroke="url(#footer-line)" stroke-width="1.5" filter="url(#line-glow)"/>
  <circle cx="380" cy="67" r="2.2" fill="#D4A62A" filter="url(#gold-glow)"/>

  ${taglinePaths}
</svg>
`;
}

function buildTaglineSvg() {
  const bank = createGlyphBank("tg");
  const taglinePath = bank.addText(
    "WELCOME TO THE WORKSPACE",
    { font: "ibm-bold", x: 380, y: 27, fontSize: 14, letterSpacing: 2.2, anchor: "middle" },
    { fill: "#EFE3CC" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="44" viewBox="0 0 760 44" role="img" aria-label="WELCOME TO THE WORKSPACE">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="760" height="44" fill="#0F0D0C"/>
  <line x1="80" y1="22" x2="218" y2="22" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="542" y1="22" x2="680" y2="22" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="229" y="19" width="5" height="5" transform="rotate(45 231.5 21.5)" fill="#D4A62A"/>
  <rect x="526" y="19" width="5" height="5" transform="rotate(45 528.5 21.5)" fill="#D4A62A"/>
  ${taglinePath}
</svg>
`;
}

function buildLetsBuildSvg() {
  const bank = createGlyphBank("lb");
  const linePath = bank.addText(
    "Let's build something.",
    { font: "ibm-bold", x: 380, y: 27, fontSize: 14, letterSpacing: 1.4, anchor: "middle" },
    { fill: "#EFE3CC" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="44" viewBox="0 0 760 44" role="img" aria-label="Let's build something.">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="760" height="44" fill="#0F0D0C"/>
  <line x1="100" y1="22" x2="238" y2="22" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="522" y1="22" x2="660" y2="22" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="249" y="19" width="5" height="5" transform="rotate(45 251.5 21.5)" fill="{{ACCENT}}"/>
  <rect x="506" y="19" width="5" height="5" transform="rotate(45 508.5 21.5)" fill="{{ACCENT}}"/>
  ${linePath}
</svg>
`;
}

writeSvg("header.svg", buildHeaderSvg());
buildButtonSvg("btn-instagram.svg", "instagram", [{ text: "Instagram", fill: "#EFE3CC" }], "Instagram");
buildButtonSvg(
  "btn-red-studios.svg",
  "instagram",
  [
    { text: "THE ", fill: "#EFE3CC" },
    { text: "RED", fill: "#E30202" },
    { text: " STUDIOS", fill: "#EFE3CC" },
  ],
  "THE RED STUDIOS Instagram",
);
buildButtonSvg("btn-linkedin.svg", "linkedin", [{ text: "LinkedIn", fill: "#EFE3CC" }], "LinkedIn");
buildButtonSvg("btn-email.svg", "email", [{ text: "Email", fill: "#EFE3CC" }], "Email");
buildButtonSvg("btn-github.svg", "github", [{ text: "GitHub", fill: "#EFE3CC" }], "GitHub");
writeSvg("tagline.svg", buildTaglineSvg());
writeSvg("lets-build.svg", buildLetsBuildSvg());
writeSvg("divider.svg", buildDividerSvg());
writeSvg("about.svg", buildAboutSvg());
writeSvg("lanes.svg", buildLanesSvg());
writeSvg("projects.svg", buildProjectsFilmStripSvg());
writeSvg("hackathons.svg", buildHackathonsSvg());
writeSvg("footer.svg", buildFooterSvg());

writeSvg("heading-about.svg", buildSectionBannerSvg("ABOUT_ME", "DOSSIER"));
writeSvg("heading-projects.svg", buildSectionBannerSvg("PROJECTS", "FILM_STRIP"));
writeSvg("heading-contrib.svg", buildSectionBannerSvg("CONTRIBUTION_GRAPH", "ACTIVITY"));
writeSvg("heading-stack.svg", buildSectionBannerSvg("TECH_STACK", "TOOLS"));
writeSvg("heading-stats.svg", buildSectionBannerSvg("GITHUB_STATS", "TELEMETRY"));
writeSvg("heading-hackathons.svg", buildSectionBannerSvg("HACKATHON_LOG", "EVENTS"));
writeSvg("heading-telegram.svg", buildSectionBannerSvg("TELEGRAM", "CONTACT"));
