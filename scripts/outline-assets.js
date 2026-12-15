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

function buildSectionBannerSvg(headingText, commandText, countText = "") {
  const bank = createGlyphBank("bn");
  const nameOpts = { font: "ibm-bold", x: 30, y: 25.5, fontSize: 16, letterSpacing: 1.5, anchor: "start" };
  const headingPath = bank.addText(headingText, nameOpts, { fill: "#EFE3CC" });
  const nameW = measureTextWidth(headingText, { font: "ibm-bold", fontSize: 16, letterSpacing: 1.5 });
  const cmdX = Math.round(30 + nameW + 16);
  const cmdPath = bank.addText(
    commandText,
    { font: "space-regular", x: cmdX, y: 25, fontSize: 10.5, letterSpacing: 0.45, anchor: "start" },
    { fill: "{{R55}}" },
  );
  let countPath = "";
  if (countText) {
    const cmdW = measureTextWidth(commandText, { font: "space-regular", fontSize: 10.5, letterSpacing: 0.45 });
    const countX = Math.round(cmdX + cmdW + 12);
    countPath = `\n  ${bank.addText(
      countText,
      { font: "space-bold", x: countX, y: 25, fontSize: 10.5, letterSpacing: 0.45, anchor: "start" },
      { fill: "{{R100}}" },
    )}`;
  }

  const ariaLabel = countText ? `${headingText} — ${commandText} ${countText}` : `${headingText} — ${commandText}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="40" viewBox="0 0 760 40" role="img" aria-label="${ariaLabel}">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="760" height="40" fill="#0F0D0C"/>
  <rect x="16" y="17" width="6" height="6" fill="{{R100}}"/>
  ${headingPath}
  ${cmdPath}${countPath}
</svg>
`;
}

function buildDividerSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="24" viewBox="0 0 760 24" role="img" aria-hidden="true">
  <rect width="760" height="24" fill="#0F0D0C"/>
  <line x1="16" y1="12" x2="368" y2="12" stroke="{{R30}}" stroke-width="1"/>
  <line x1="392" y1="12" x2="744" y2="12" stroke="{{R30}}" stroke-width="1"/>
  <circle cx="380" cy="12" r="4" fill="none" stroke="{{R80}}" stroke-width="1"/>
  <line x1="373" y1="12" x2="387" y2="12" stroke="{{R80}}" stroke-width="1"/>
  <line x1="380" y1="5" x2="380" y2="19" stroke="{{R80}}" stroke-width="1"/>
  <circle cx="380" cy="12" r="1.2" fill="{{R80}}"/>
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
  const commits = [
    {
      hash: "f8a2",
      head: true,
      spans: [{ text: "joined the Media Committee, ICYM Kokkada Parish", fill: "#EFE3CC" }],
    },
    {
      hash: "d4c1",
      spans: [{ text: "built the Sustain-IQ 24-hour hackathon event clock", fill: "#EFE3CC" }],
    },
    {
      hash: "b93e",
      spans: [{ text: "entered Tech Nova NextGen Build-a-thon: smart drainage", fill: "#EFE3CC" }],
    },
    {
      hash: "9e70",
      spans: [{ text: "entered Karnataka Hardware Hackathon: AI Road Health Scanner", fill: "#EFE3CC" }],
    },
    {
      hash: "7a14",
      spans: [{ text: "shipped VVCE Connect, campus platform on Supabase", fill: "#EFE3CC" }],
    },
    {
      hash: "5c8b",
      spans: [{ text: "built Smart Disaster Monitoring System for Smart India Hackathon", fill: "#EFE3CC" }],
    },
    {
      hash: "3f29",
      spans: [
        { text: "founded THE ", fill: "#EFE3CC" },
        { text: "RED", fill: "#E30202", font: "space-bold" },
        { text: " STUDIOS (", fill: "#EFE3CC" },
        { text: "RED", fill: "#E30202", font: "space-bold" },
        { text: " photo/video + ", fill: "#EFE3CC" },
        { text: "CYAN", fill: "#17A1A6", font: "space-bold" },
        { text: " digital design)", fill: "#EFE3CC" },
      ],
    },
    {
      hash: "1a00",
      spans: [{ text: "init: ECE student, VVCE Mysuru", fill: "#EFE3CC" }],
    },
  ];

  const railX = 24;
  const hashX = 42;
  const msgX = 88;
  const startY = 28;
  const rowStep = 34;
  const totalH = startY + (commits.length - 1) * rowStep + 22;

  const spineSegments = commits
    .slice(0, -1)
    .map((_, i) => {
      const y1 = startY - 4 + i * rowStep + 6;
      const y2 = startY - 4 + (i + 1) * rowStep - 6;
      return `  <line x1="${railX}" y1="${y1}" x2="${railX}" y2="${y2}" stroke="{{R30}}" stroke-width="1"/>`;
    })
    .join("\n");

  const rowsSvg = commits
    .map((c, i) => {
      const y = startY + i * rowStep;
      const cy = y - 4;
      const sqSize = c.head ? 7 : 6;
      const sqFill = c.head ? "{{R100}}" : "{{R80}}";
      const nodeSq = `  <rect x="${railX - sqSize / 2}" y="${cy - sqSize / 2}" width="${sqSize}" height="${sqSize}" fill="${sqFill}"/>`;
      const hashPath = bank.addText(
        c.hash,
        { font: "space-regular", x: hashX, y, fontSize: 12, letterSpacing: 0.4, anchor: "start" },
        { fill: "{{R30}}" },
      );
      const rowSpans = c.head
        ? [{ text: "(HEAD -> main) ", fill: "{{R100}}", font: "space-bold" }, ...c.spans]
        : c.spans;
      const msgPath = bank.addSpans(rowSpans, {
        x: msgX,
        y,
        anchor: "start",
        defaultFont: "space-regular",
        defaultSize: 12.8,
        defaultSpacing: 0,
      });
      return `${nodeSq}\n  ${hashPath}\n  ${msgPath}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="git log --graph — About Chris commit history">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="760" height="${totalH}" fill="#0F0D0C"/>
${spineSegments}
${rowsSvg}
</svg>
`;
}

function buildStackSvg() {
  const bank = createGlyphBank("st");

  const stackIcons = {
    Arduino: `<path fill="#EFE3CC" d="M18.087 6.146c-.3 0-.607.017-.907.069-2.532.367-4.23 2.239-5.18 3.674-.95-1.435-2.648-3.307-5.18-3.674a6.5 6.5 0 0 0-.907-.069C2.648 6.146 0 8.77 0 12s2.656 5.854 5.913 5.854c.3 0 .607-.017.916-.069 2.531-.376 4.23-2.247 5.18-3.683.949 1.436 2.647 3.307 5.18 3.683.299.043.607.069.915.069C21.344 17.854 24 15.23 24 12s-2.656-5.854-5.913-5.854M6.53 15.734a4 4 0 0 1-.625.043c-2.148 0-3.889-1.7-3.889-3.777 0-2.085 1.749-3.777 3.898-3.777q.312.002.624.043c2.39.35 3.847 2.768 4.347 3.734-.508.974-1.974 3.384-4.355 3.734m11.558.043q-.312-.002-.624-.043c-2.39-.35-3.856-2.768-4.347-3.734.491-.966 1.957-3.384 4.347-3.734q.312-.041.624-.043c2.149 0 3.89 1.7 3.89 3.777 0 2.085-1.75 3.777-3.89 3.777m1.65-4.404v1.134h-1.205v1.182h-1.156v-1.182H16.17v-1.134h1.206V10.19h1.156v1.183zM4.246 12.498H7.82v-1.125H4.245v1.125z"/>`,
    ESP32: `<path fill="#EFE3CC" d="M12.926 19.324a7.6 7.6 0 0 0-2.983-6.754 7.44 7.44 0 0 0-3.828-1.554.697.697 0 0 1-.606-.731.674.674 0 0 1 .743-.617 8.97 8.97 0 0 1 8 9.805 8 8 0 0 1-.298 1.542l1.989.56a11 11 0 0 0 1.714-.651 12 12 0 0 0 .217-2.343A12.57 12.57 0 0 0 7.212 6.171a5.5 5.5 0 0 0-2 0 4.35 4.35 0 0 0-2.16 1.337 4.274 4.274 0 0 0 1.909 6.856 10 10 0 0 0 1.074.195 4.01 4.01 0 0 1 3.337 3.954 3.97 3.97 0 0 1-.64 2.16l1.371.88a10 10 0 0 0 2.057.342 7.5 7.5 0 0 0 .754-2.628m.16 4.73A13.073 13.073 0 0 1 .001 10.983 12.98 12.98 0 0 1 3.83 1.737l.743.697a12.067 12.067 0 0 0 0 17.141 12.067 12.067 0 0 0 17.141 0l.697.697a12.97 12.97 0 0 1-9.336 3.726M24 10.993A10.993 10.993 0 0 0 12.949 0c-.389 0-.766 0-1.143.057l-.252.732a18.91 18.91 0 0 1 11.588 11.576l.731-.263c0-.366.069-.732.069-1.143m-1.269 5.165A17.53 17.53 0 0 0 7.818 1.27a11 11 0 0 0-2.457 1.77v1.635A13.92 13.92 0 0 1 19.268 18.57h1.634a11.7 11.7 0 0 0 1.771-2.446M7.92 17.884a1.691 1.691 0 1 1-1.69-1.691 1.69 1.69 0 0 1 1.69 1.691"/>`,
    C: `<path fill="#EFE3CC" d="M12 1.2 21.35 6.6v10.8L12 22.8 2.65 17.4V6.6Z"/>${textToPathElement(
      "C",
      { font: "ibm-bold", x: 12, y: 17.3, fontSize: 15, anchor: "middle", precision: 2 },
      { fill: "#0F0D0C" },
    )}`,
    Python: `<path fill="#EFE3CC" d="M11.858 0c-.978.005-1.913.088-2.736.234C6.7.662 6.26 1.558 6.26 3.21v2.182h5.725v.727H4.111c-1.664 0-3.121 1-3.577 2.903-.526 2.181-.549 3.542 0 5.82.407 1.694 1.379 2.902 3.043 2.902h1.969v-2.616c0-1.89 1.635-3.557 3.576-3.557h5.72c1.591 0 2.862-1.31 2.862-2.91v-5.45c0-1.553-1.309-2.718-2.863-2.977A18 18 0 0 0 11.858 0M8.762 1.755c.591 0 1.074.491 1.074 1.095 0 .601-.483 1.087-1.074 1.087A1.08 1.08 0 0 1 7.688 2.85c0-.604.48-1.095 1.074-1.095m9.656 4.364v2.543c0 1.971-1.671 3.63-3.577 3.63H9.122c-1.566 0-2.862 1.34-2.862 2.91v5.452c0 1.551 1.349 2.464 2.862 2.91 1.813.532 3.55.628 5.72 0 1.44-.418 2.862-1.258 2.862-2.91V18.47h-5.719v-.727h8.582c1.664 0 2.284-1.16 2.862-2.903.598-1.793.573-3.518 0-5.819-.41-1.656-1.196-2.903-2.862-2.903zm-3.216 13.807a1.08 1.08 0 0 1 1.074 1.088c0 .604-.48 1.094-1.074 1.094-.592 0-1.075-.49-1.075-1.094 0-.601.483-1.088 1.075-1.088"/>`,
    TypeScript: `<path fill="#EFE3CC" d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.742 0-1.332.182-1.77.546-.439.364-.658.89-.658 1.577 0 .505.143.92.428 1.246.285.326.717.606 1.295.84l1.17.477c.925.374 1.624.854 2.097 1.44.473.586.71 1.32.71 2.2 0 1.092-.39 1.97-1.17 2.634-.78.664-1.83 1.002-3.15 1.002-.743 0-1.458-.088-2.146-.263a6.83 6.83 0 0 1-1.575-.544v-2.518c.552.345 1.144.603 1.778.773.633.17 1.238.255 1.815.255.78 0 1.396-.168 1.847-.505.451-.337.677-.822.677-1.455 0-.52-.163-.95-.49-1.29-.327-.34-.816-.628-1.468-.864l-1.15-.456c-1.956-.782-2.934-1.996-2.934-3.642 0-1.026.382-1.856 1.146-2.492.764-.636 1.76-0.954 2.988-.954zM9.54 9.87h3.361v11.85H10.45V12.78H7.311V9.87z"/>`,
    JavaScript: `<rect width="22" height="22" x="1" y="1" rx="2" fill="#EFE3CC"/>${textToPathElement(
      "JS",
      { font: "ibm-bold", x: 21.2, y: 20.4, fontSize: 12, letterSpacing: -0.5, anchor: "end", precision: 2 },
      { fill: "#0F0D0C" },
    )}`,
    HTML: `<path fill="#EFE3CC" d="M1.5 0h21l-1.91 21.563L11.977 24l-8.564-2.438L1.5 0zm7.031 9.75l-.232-2.718 10.059.003.23-2.622L5.412 4.41l.698 8.01h9.126l-.326 3.426-2.91.804-2.955-.81-.188-2.11H6.248l.33 4.171L12 19.351l5.379-1.443.744-8.157H8.531z"/>`,
    Tailwind: `<path fill="#EFE3CC" d="M12.001 4.8c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.913.228 1.565.89 2.288 1.624C13.666 10.618 15.027 12 18.001 12c3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.913-.228-1.565-.89-2.288-1.624C16.337 6.182 14.976 4.8 12.001 4.8zM6.001 12c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.913.228 1.565.89 2.288 1.624 1.177 1.194 2.538 2.576 5.512 2.576 3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.913-.228-1.565-.89-2.288-1.624C10.337 13.382 8.976 12 6.001 12z"/>`,
    Supabase: `<path fill="#EFE3CC" d="M21.362 9.354H12V.396a.396.396 0 0 0-.716-.233L2.203 12.424l-.401.562a1.04 1.04 0 0 0 .836 1.644H12v8.958c0 .332.394.503.628.267l9.102-9.227c.234-.237.234-.62 0-.854z"/>`,
    Vercel: `<path fill="#EFE3CC" d="M12 2L22.5 20.5H1.5Z"/>`,
    GitHub: `<path fill="#EFE3CC" fill-rule="evenodd" clip-rule="evenodd" d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.2-1.6-1.2-1.6-.98-.67.07-.66.07-.66 1.09.08 1.66 1.12 1.66 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.4 0-1.19.43-2.17 1.12-2.93-.11-.28-.49-1.39.11-2.89 0 0 .92-.3 3 1.12a10.4 10.4 0 0 1 5.46 0c2.08-1.42 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.74 1.12 2.93 0 4.2-2.55 5.12-4.98 5.39.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27z"/>`,
  };

  const rows = [
    ["Arduino", "ESP32", "C", "Python", "MATLAB", "TypeScript", "JavaScript", "HTML"],
    ["Tailwind", "Supabase", "Vercel", "GitHub", "Logisim", "Canva", "After Effects"],
  ];

  const rowTops = [16, 86];
  const leftMargin = 16;
  const usableW = 728;
  const itemsSvg = rows
    .map((row, rIdx) => {
      const topY = rowTops[rIdx];
      const step = usableW / row.length;
      return row
        .map((name, cIdx) => {
          const cx = Number((leftMargin + step * (cIdx + 0.5)).toFixed(1));
          const icon = stackIcons[name];
          if (icon) {
            const labelPath = bank.addText(
              name,
              { font: "space-regular", x: cx, y: topY + 40, fontSize: 10, letterSpacing: 0.2, anchor: "middle" },
              { fill: "#EFE3CC" },
            );
            return `  <g transform="translate(${(cx - 12).toFixed(1)},${topY})">${icon}</g>\n  ${labelPath}`;
          }
          const textW = measureTextWidth(name, { font: "space-regular", fontSize: 10, letterSpacing: 0.2 });
          const tagW = Math.ceil(textW + 16);
          const tagH = 24;
          const tagX = Number((cx - tagW / 2).toFixed(1));
          const tagY = topY + 12;
          const labelPath = bank.addText(
            name,
            { font: "space-regular", x: cx, y: tagY + 15.5, fontSize: 10, letterSpacing: 0.2, anchor: "middle" },
            { fill: "#EFE3CC" },
          );
          return `  <rect x="${tagX}" y="${tagY}" width="${tagW}" height="${tagH}" rx="2" fill="none" stroke="{{R30}}" stroke-width="1"/>\n  ${labelPath}`;
        })
        .join("\n");
    })
    .join("\n");

  const totalH = 148;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="Tech Stack — 15 tools: Arduino, ESP32, C, Python, MATLAB, TypeScript, JavaScript, HTML, Tailwind, Supabase, Vercel, GitHub, Logisim, Canva, After Effects">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="760" height="${totalH}" fill="#0F0D0C"/>
${itemsSvg}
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
  <line x1="100" y1="22" x2="238" y2="22" stroke="{{R30}}" stroke-width="1"/>
  <line x1="522" y1="22" x2="660" y2="22" stroke="{{R30}}" stroke-width="1"/>
  <rect x="249" y="19.5" width="5" height="5" fill="{{R100}}"/>
  <rect x="506" y="19.5" width="5" height="5" fill="{{R100}}"/>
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
writeSvg("stack.svg", buildStackSvg());
writeSvg("lanes.svg", buildLanesSvg());
writeSvg("projects.svg", buildProjectsFilmStripSvg());
writeSvg("hackathons.svg", buildHackathonsSvg());
writeSvg("footer.svg", buildFooterSvg());

writeSvg("heading-about.svg", buildSectionBannerSvg("ABOUT_ME", "git log --graph"));
writeSvg("heading-stack.svg", buildSectionBannerSvg("TECH_STACK", "ls ~/stack | wc -l", "15"));
writeSvg("heading-stats.svg", buildSectionBannerSvg("GITHUB_STATS", "gh api telemetry"));
writeSvg("heading-contrib.svg", buildSectionBannerSvg("CONTRIBUTION_GRAPH", "gh contribution --year"));
writeSvg("heading-projects.svg", buildSectionBannerSvg("PROJECTS", "ls ./missions"));
writeSvg("heading-hackathons.svg", buildSectionBannerSvg("HACKATHON_LOG", "cat ./hackathons.log"));
writeSvg("heading-telegram.svg", buildSectionBannerSvg("TELEGRAM", "ping @chz07yon"));
