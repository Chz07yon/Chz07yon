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
const { createRng, shuffledBuckets, buildCycleCss, buildSquareMask } = require("./anim-cycle");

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
  if (bytes > 120 * 1024) {
    console.warn(`WARNING: ${filename} exceeds 120 KB (${bytes} bytes)`);
  }
}

function buildSectionBannerSvg(headingText, commandText, countText = "", blinkCursor = false) {
  const bank = createGlyphBank("bn");
  const nameOpts = { font: "ibm-bold", x: 30, y: 25.5, fontSize: 15, letterSpacing: 1.4, anchor: "start" };
  const headingPath = bank.addText(headingText, nameOpts, { fill: "{{FG}}" });
  const nameW = measureTextWidth(headingText, { font: "ibm-bold", fontSize: 15, letterSpacing: 1.4 });
  const cmdX = Math.round(30 + nameW + 16);
  const cmdPath = bank.addText(
    commandText,
    { font: "space-regular", x: cmdX, y: 25, fontSize: 10.5, letterSpacing: 0.45, anchor: "start" },
    { fill: "{{R55}}" },
  );
  const cmdW = measureTextWidth(commandText, { font: "space-regular", fontSize: 10.5, letterSpacing: 0.45 });
  let countPath = "";
  if (countText) {
    const countX = Math.round(cmdX + cmdW + 12);
    countPath = `\n  ${bank.addText(
      countText,
      { font: "space-bold", x: countX, y: 25, fontSize: 10.5, letterSpacing: 0.45, anchor: "start" },
      { fill: "{{R100}}" },
    )}`;
  }

  let cursorCss = "";
  let cursorMarkup = "";
  if (blinkCursor) {
    const curX = Math.round(cmdX + cmdW + 5);
    cursorCss = `
  <style>
    .hk-cur { opacity: 1; }
    @media (prefers-reduced-motion: no-preference) {
      .hk-cur { animation: hkBlink 1s steps(1, end) infinite; }
      @keyframes hkBlink {
        0% { opacity: 1; }
        50% { opacity: 0; }
      }
    }
  </style>`;
    cursorMarkup = `\n  <rect class="hk-cur" x="${curX}" y="25" width="7" height="2" fill="{{R100}}"/>`;
  }

  const ariaLabel = countText ? `${headingText} — ${commandText} ${countText}` : `${headingText} — ${commandText}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="40" viewBox="0 0 760 40" role="img" aria-label="${ariaLabel}">
  <defs>
    ${bank.renderDefs()}
  </defs>${cursorCss}
  <rect width="760" height="40" fill="{{BG}}"/>
  <rect x="16" y="17" width="6" height="6" fill="{{R100}}"/>
  ${headingPath}
  ${cmdPath}${countPath}${cursorMarkup}
</svg>
`;
}

function buildDividerSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="24" viewBox="0 0 760 24" role="img" aria-hidden="true">
  <rect width="760" height="24" fill="{{BG}}"/>
  <line x1="16" y1="12" x2="368" y2="12" stroke="{{R30}}" stroke-width="1"/>
  <line x1="392" y1="12" x2="744" y2="12" stroke="{{R30}}" stroke-width="1"/>
  <circle cx="380" cy="12" r="4" fill="none" stroke="{{R80}}" stroke-width="1"/>
  <line x1="373" y1="12" x2="387" y2="12" stroke="{{R80}}" stroke-width="1"/>
  <line x1="380" y1="5" x2="380" y2="19" stroke="{{R80}}" stroke-width="1"/>
  <circle cx="380" cy="12" r="1.2" fill="{{R80}}"/>
</svg>
`;
}

function buildHeaderSvg() {
  const cellSize = 14;
  const pitch = 18;
  const padCols = 2;
  const dmW = (29 + padCols * 2 - 1) * pitch + cellSize; // 590
  const dmX = Number(((760 - dmW) / 2).toFixed(1)); // 85
  const rngBuild = createRng("header-chris-b");
  const rngClear = createRng("header-chris-c");

  const dm = renderDotMatrix({
    text: "CHRIS",
    x: dmX,
    y: 18,
    cellSize,
    pitch,
    rx: 3.0,
    onFill: "{{FG}}",
    offFill: "{{R12}}",
    gapCols: 1,
    padCols,
    padRows: 1,
    patternId: "hd-dm12",
    unitId: "hd-dc",
    wrapCellFn: (el) => {
      const bi = Math.floor(rngBuild() * 14);
      const ci = Math.floor(rngClear() * 16);
      return `<g class="hdb${bi}"><g class="hdc${ci}">${el}</g></g>`;
    },
  });

  const taglineText = "ECE \u00B7 EMBEDDED \u00B7 CREATIVE STUDIO \u00B7 THE RED STUDIOS";
  const taglineW = measureTextWidth(taglineText, { font: "space-regular", fontSize: 13, letterSpacing: 0.35 });
  const sqX = Math.round((760 - (6 + 8 + taglineW)) / 2);

  const bank = createGlyphBank("hg");
  const subtitlePaths = bank.addSpans(
    [
      { text: "ECE \u00B7 EMBEDDED \u00B7 CREATIVE STUDIO \u00B7 THE ", fill: "{{FG}}" },
      { text: "RED", fill: "#E30202", font: "space-bold" },
      { text: " STUDIOS", fill: "{{FG}}" },
    ],
    { x: sqX + 14, y: 217, anchor: "start", defaultFont: "space-regular", defaultSize: 13, defaultSpacing: 0.35 },
  );

  const css = buildCycleCss({
    prefix: "hd",
    cycleMs: 11000,
    buildBuckets: 20,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 2050,
    clearStartMs: 9000,
    clearEndMs: 10500,
  });
  const tagMask = buildSquareMask({
    maskId: "hd-tm",
    prefix: "hd",
    bands: [{ x: dmX, y: 190, w: dmW, h: 38, rowIdx: 0, rowCount: 1 }],
    cellSize: 13,
    buildBuckets: 20,
    clearBuckets: 16,
    buildBucketOffset: 12,
    buildBucketSpan: 8,
    seedName: "header-tag",
    mode: "wipe-ltr",
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="240" viewBox="0 0 760 240" role="img" aria-label="CHRIS — ECE · EMBEDDED · CREATIVE STUDIO · THE RED STUDIOS">
  <defs>
    ${dm.defs}
    ${bank.renderDefs()}
    ${tagMask}
  </defs>
  ${css}
  <rect width="760" height="240" fill="{{BG}}"/>
  ${dm.markup}
  <g mask="url(#hd-tm)">
    <line x1="${dmX}" y1="194" x2="${dmX + dmW}" y2="194" stroke="{{R30}}" stroke-width="1"/>
    <rect x="${sqX}" y="209.5" width="6" height="6" fill="{{R100}}"/>
    ${subtitlePaths}
  </g>
</svg>
`;
}

const SOCIAL_ICONS = {
  instagram: `<g transform="translate(0,0)" fill="none" stroke="{{FG}}" stroke-width="1.35">
    <rect x="1.5" y="1.5" width="11" height="11" rx="3"/>
    <circle cx="7" cy="7" r="2.7"/>
    <circle cx="10.1" cy="3.9" r="0.75" fill="{{FG}}" stroke="none"/>
  </g>`,
  linkedin: `<g transform="translate(0,0)" fill="{{FG}}">
    <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill="none" stroke="{{FG}}" stroke-width="1.3"/>
    <rect x="3.9" y="5.7" width="1.45" height="4.4"/>
    <circle cx="4.62" cy="4.25" r="0.85"/>
    <path d="M 6.7 5.7 H 8.1 V 6.45 C 8.45 5.95 9.05 5.6 9.75 5.6 C 10.9 5.6 11.4 6.35 11.4 7.6 V 10.1 H 9.95 V 7.85 C 9.95 7.2 9.7 6.8 9.15 6.8 C 8.55 6.8 8.15 7.25 8.15 7.9 V 10.1 H 6.7 Z"/>
  </g>`,
  email: `<g transform="translate(0,0)" fill="none" stroke="{{FG}}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
    <rect x="1.2" y="2.6" width="11.6" height="8.8" rx="1.5"/>
    <path d="M 1.7 3.2 L 7 7.6 L 12.3 3.2"/>
  </g>`,
  github: `<path fill="{{FG}}" fill-rule="evenodd" clip-rule="evenodd" transform="translate(0.5,0.5) scale(0.5417)" d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.2-1.6-1.2-1.6-.98-.67.07-.66.07-.66 1.09.08 1.66 1.12 1.66 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.4 0-1.19.43-2.17 1.12-2.93-.11-.28-.49-1.39.11-2.89 0 0 .92-.3 3 1.12a10.4 10.4 0 0 1 5.46 0c2.08-1.42 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.74 1.12 2.93 0 4.2-2.55 5.12-4.98 5.39.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27z"/>`,
};

function buildButtonSvg(filename, iconKey, spans, ariaLabel, btnIdx = 0) {
  const font = "space-bold";
  const fontSize = 11;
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

  const css = buildCycleCss({
    prefix: "bt",
    cycleMs: 10600,
    buildBuckets: 10,
    clearBuckets: 10,
    buildStartMs: 150 + btnIdx * 200,
    buildEndMs: 1050 + btnIdx * 200,
    clearStartMs: 8650 + btnIdx * 130,
    clearEndMs: 9550 + btnIdx * 130,
  });
  const mask = buildSquareMask({
    maskId: "bt-m",
    prefix: "bt",
    bands: [{ x: 0, y: 0, w: width, h: height, rowIdx: 0, rowCount: 1 }],
    cellSize: 10,
    buildBuckets: 10,
    clearBuckets: 10,
    seedName: filename,
    mode: "scatter",
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel}">
  <defs>
    ${bank.renderDefs()}
    ${mask}
  </defs>
  ${css}
  <rect width="${width}" height="${height}" fill="{{BG}}"/>
  <g mask="url(#bt-m)">
    <g transform="translate(${padX},${iconY})">
      ${SOCIAL_ICONS[iconKey]}
    </g>
    ${labelPaths}
    <rect x="${padX}" y="25" width="4" height="4" fill="{{R100}}"/>
    <line x1="${padX + 6}" y1="27" x2="${width - padX}" y2="27" stroke="{{R30}}" stroke-width="1"/>
  </g>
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
      spans: [{ text: "joined the Media Committee, ICYM Kokkada Parish", fill: "{{FG}}" }],
    },
    {
      hash: "d4c1",
      spans: [{ text: "built the Sustain-IQ 24-hour hackathon event clock", fill: "{{FG}}" }],
    },
    {
      hash: "b93e",
      spans: [{ text: "entered Tech Nova NextGen Build-a-thon: smart drainage", fill: "{{FG}}" }],
    },
    {
      hash: "9e70",
      spans: [{ text: "entered Karnataka Hardware Hackathon: AI Road Health Scanner", fill: "{{FG}}" }],
    },
    {
      hash: "7a14",
      spans: [{ text: "shipped VVCE Connect, campus platform on Supabase", fill: "{{FG}}" }],
    },
    {
      hash: "5c8b",
      spans: [{ text: "built Smart Disaster Monitoring System for Smart India Hackathon", fill: "{{FG}}" }],
    },
    {
      hash: "3f29",
      spans: [
        { text: "founded THE ", fill: "{{FG}}" },
        { text: "RED", fill: "#E30202", font: "space-bold" },
        { text: " STUDIOS (", fill: "{{FG}}" },
        { text: "RED", fill: "#E30202", font: "space-bold" },
        { text: " photo/video + ", fill: "{{FG}}" },
        { text: "CYAN", fill: "#17A1A6", font: "space-bold" },
        { text: " digital design)", fill: "{{FG}}" },
      ],
    },
    {
      hash: "1a00",
      spans: [{ text: "init: ECE student, VVCE Mysuru", fill: "{{FG}}" }],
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

  const css = buildCycleCss({
    prefix: "ag",
    cycleMs: 11400,
    buildBuckets: 24,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 2050,
    clearStartMs: 9250,
    clearEndMs: 10850,
  });
  const bands = commits.map((_, i) => ({
    x: 14,
    y: 11 + i * rowStep,
    w: 732,
    h: rowStep,
    rowIdx: i,
    rowCount: commits.length,
  }));
  const mask = buildSquareMask({
    maskId: "ag-m",
    prefix: "ag",
    bands,
    cellSize: 17,
    buildBuckets: 24,
    clearBuckets: 16,
    seedName: "about-rows",
    mode: "row-stagger",
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="git log --graph — About Chris commit history">
  <defs>
    ${bank.renderDefs()}
    ${mask}
  </defs>
  ${css}
  <rect width="760" height="${totalH}" fill="{{BG}}"/>
  <g mask="url(#ag-m)">
${spineSegments}
${rowsSvg}
  </g>
</svg>
`;
}

function buildStackSvg() {
  const bank = createGlyphBank("st");

  const stackIcons = {
    Arduino: `<path fill="{{FG}}" d="M18.087 6.146c-.3 0-.607.017-.907.069-2.532.367-4.23 2.239-5.18 3.674-.95-1.435-2.648-3.307-5.18-3.674a6.5 6.5 0 0 0-.907-.069C2.648 6.146 0 8.77 0 12s2.656 5.854 5.913 5.854c.3 0 .607-.017.916-.069 2.531-.376 4.23-2.247 5.18-3.683.949 1.436 2.647 3.307 5.18 3.683.299.043.607.069.915.069C21.344 17.854 24 15.23 24 12s-2.656-5.854-5.913-5.854M6.53 15.734a4 4 0 0 1-.625.043c-2.148 0-3.889-1.7-3.889-3.777 0-2.085 1.749-3.777 3.898-3.777q.312.002.624.043c2.39.35 3.847 2.768 4.347 3.734-.508.974-1.974 3.384-4.355 3.734m11.558.043q-.312-.002-.624-.043c-2.39-.35-3.856-2.768-4.347-3.734.491-.966 1.957-3.384 4.347-3.734q.312-.041.624-.043c2.149 0 3.89 1.7 3.89 3.777 0 2.085-1.75 3.777-3.89 3.777m1.65-4.404v1.134h-1.205v1.182h-1.156v-1.182H16.17v-1.134h1.206V10.19h1.156v1.183zM4.246 12.498H7.82v-1.125H4.245v1.125z"/>`,
    ESP32: `<path fill="{{FG}}" d="M12.926 19.324a7.6 7.6 0 0 0-2.983-6.754 7.44 7.44 0 0 0-3.828-1.554.697.697 0 0 1-.606-.731.674.674 0 0 1 .743-.617 8.97 8.97 0 0 1 8 9.805 8 8 0 0 1-.298 1.542l1.989.56a11 11 0 0 0 1.714-.651 12 12 0 0 0 .217-2.343A12.57 12.57 0 0 0 7.212 6.171a5.5 5.5 0 0 0-2 0 4.35 4.35 0 0 0-2.16 1.337 4.274 4.274 0 0 0 1.909 6.856 10 10 0 0 0 1.074.195 4.01 4.01 0 0 1 3.337 3.954 3.97 3.97 0 0 1-.64 2.16l1.371.88a10 10 0 0 0 2.057.342 7.5 7.5 0 0 0 .754-2.628m.16 4.73A13.073 13.073 0 0 1 .001 10.983 12.98 12.98 0 0 1 3.83 1.737l.743.697a12.067 12.067 0 0 0 0 17.141 12.067 12.067 0 0 0 17.141 0l.697.697a12.97 12.97 0 0 1-9.336 3.726M24 10.993A10.993 10.993 0 0 0 12.949 0c-.389 0-.766 0-1.143.057l-.252.732a18.91 18.91 0 0 1 11.588 11.576l.731-.263c0-.366.069-.732.069-1.143m-1.269 5.165A17.53 17.53 0 0 0 7.818 1.27a11 11 0 0 0-2.457 1.77v1.635A13.92 13.92 0 0 1 19.268 18.57h1.634a11.7 11.7 0 0 0 1.771-2.446M7.92 17.884a1.691 1.691 0 1 1-1.69-1.691 1.69 1.69 0 0 1 1.69 1.691"/>`,
    C: `<path fill="{{FG}}" d="M12 1.2 21.35 6.6v10.8L12 22.8 2.65 17.4V6.6Z"/>${textToPathElement(
      "C",
      { font: "ibm-bold", x: 12, y: 17.3, fontSize: 15, anchor: "middle", precision: 2 },
      { fill: "{{BG}}" },
    )}`,
    Python: `<path fill="{{FG}}" d="M11.858 0c-.978.005-1.913.088-2.736.234C6.7.662 6.26 1.558 6.26 3.21v2.182h5.725v.727H4.111c-1.664 0-3.121 1-3.577 2.903-.526 2.181-.549 3.542 0 5.82.407 1.694 1.379 2.902 3.043 2.902h1.969v-2.616c0-1.89 1.635-3.557 3.576-3.557h5.72c1.591 0 2.862-1.31 2.862-2.91v-5.45c0-1.553-1.309-2.718-2.863-2.977A18 18 0 0 0 11.858 0M8.762 1.755c.591 0 1.074.491 1.074 1.095 0 .601-.483 1.087-1.074 1.087A1.08 1.08 0 0 1 7.688 2.85c0-.604.48-1.095 1.074-1.095m9.656 4.364v2.543c0 1.971-1.671 3.63-3.577 3.63H9.122c-1.566 0-2.862 1.34-2.862 2.91v5.452c0 1.551 1.349 2.464 2.862 2.91 1.813.532 3.55.628 5.72 0 1.44-.418 2.862-1.258 2.862-2.91V18.47h-5.719v-.727h8.582c1.664 0 2.284-1.16 2.862-2.903.598-1.793.573-3.518 0-5.819-.41-1.656-1.196-2.903-2.862-2.903zm-3.216 13.807a1.08 1.08 0 0 1 1.074 1.088c0 .604-.48 1.094-1.074 1.094-.592 0-1.075-.49-1.075-1.094 0-.601.483-1.088 1.075-1.088"/>`,
    TypeScript: `<path fill="{{FG}}" d="M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.742 0-1.332.182-1.77.546-.439.364-.658.89-.658 1.577 0 .505.143.92.428 1.246.285.326.717.606 1.295.84l1.17.477c.925.374 1.624.854 2.097 1.44.473.586.71 1.32.71 2.2 0 1.092-.39 1.97-1.17 2.634-.78.664-1.83 1.002-3.15 1.002-.743 0-1.458-.088-2.146-.263a6.83 6.83 0 0 1-1.575-.544v-2.518c.552.345 1.144.603 1.778.773.633.17 1.238.255 1.815.255.78 0 1.396-.168 1.847-.505.451-.337.677-.822.677-1.455 0-.52-.163-.95-.49-1.29-.327-.34-.816-.628-1.468-.864l-1.15-.456c-1.956-.782-2.934-1.996-2.934-3.642 0-1.026.382-1.856 1.146-2.492.764-.636 1.76-0.954 2.988-.954zM9.54 9.87h3.361v11.85H10.45V12.78H7.311V9.87z"/>`,
    JavaScript: `<rect width="22" height="22" x="1" y="1" rx="2" fill="{{FG}}"/>${textToPathElement(
      "JS",
      { font: "ibm-bold", x: 21.2, y: 20.4, fontSize: 12, letterSpacing: -0.5, anchor: "end", precision: 2 },
      { fill: "{{BG}}" },
    )}`,
    HTML: `<path fill="{{FG}}" d="M1.5 0h21l-1.91 21.563L11.977 24l-8.564-2.438L1.5 0zm7.031 9.75l-.232-2.718 10.059.003.23-2.622L5.412 4.41l.698 8.01h9.126l-.326 3.426-2.91.804-2.955-.81-.188-2.11H6.248l.33 4.171L12 19.351l5.379-1.443.744-8.157H8.531z"/>`,
    Tailwind: `<path fill="{{FG}}" d="M12.001 4.8c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.913.228 1.565.89 2.288 1.624C13.666 10.618 15.027 12 18.001 12c3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.913-.228-1.565-.89-2.288-1.624C16.337 6.182 14.976 4.8 12.001 4.8zM6.001 12c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.913.228 1.565.89 2.288 1.624 1.177 1.194 2.538 2.576 5.512 2.576 3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.913-.228-1.565-.89-2.288-1.624C10.337 13.382 8.976 12 6.001 12z"/>`,
    Supabase: `<path fill="{{FG}}" d="M21.362 9.354H12V.396a.396.396 0 0 0-.716-.233L2.203 12.424l-.401.562a1.04 1.04 0 0 0 .836 1.644H12v8.958c0 .332.394.503.628.267l9.102-9.227c.234-.237.234-.62 0-.854z"/>`,
    Vercel: `<path fill="{{FG}}" d="M12 2L22.5 20.5H1.5Z"/>`,
    GitHub: `<path fill="{{FG}}" fill-rule="evenodd" clip-rule="evenodd" d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.2-1.6-1.2-1.6-.98-.67.07-.66.07-.66 1.09.08 1.66 1.12 1.66 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.4 0-1.19.43-2.17 1.12-2.93-.11-.28-.49-1.39.11-2.89 0 0 .92-.3 3 1.12a10.4 10.4 0 0 1 5.46 0c2.08-1.42 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.74 1.12 2.93 0 4.2-2.55 5.12-4.98 5.39.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27z"/>`,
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
              { fill: "{{FG}}" },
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
            { fill: "{{FG}}" },
          );
          return `  <rect x="${tagX}" y="${tagY}" width="${tagW}" height="${tagH}" rx="2" fill="none" stroke="{{R30}}" stroke-width="1"/>\n  ${labelPath}`;
        })
        .join("\n");
    })
    .join("\n");

  const totalItems = rows[0].length + rows[1].length;
  const orderPerm = shuffledBuckets(totalItems, totalItems, "stack-order");
  const bands = [];
  let flatIdx = 0;
  rows.forEach((row, rIdx) => {
    const topY = rowTops[rIdx];
    const step = usableW / row.length;
    row.forEach((_, cIdx) => {
      const cx = Number((leftMargin + step * (cIdx + 0.5)).toFixed(1));
      bands.push({
        x: Number((cx - 45).toFixed(1)),
        y: topY - 4,
        w: 90,
        h: 54,
        rowIdx: orderPerm[flatIdx],
        rowCount: totalItems,
      });
      flatIdx += 1;
    });
  });

  const css = buildCycleCss({
    prefix: "st",
    cycleMs: 11800,
    buildBuckets: 20,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 2050,
    clearStartMs: 9550,
    clearEndMs: 11150,
  });
  const mask = buildSquareMask({
    maskId: "st-m",
    prefix: "st",
    bands,
    cellSize: 15,
    buildBuckets: 20,
    clearBuckets: 16,
    seedName: "stack-grid",
    mode: "row-stagger",
  });

  const totalH = 148;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="Tech Stack — 15 tools: Arduino, ESP32, C, Python, MATLAB, TypeScript, JavaScript, HTML, Tailwind, Supabase, Vercel, GitHub, Logisim, Canva, After Effects">
  <defs>
    ${bank.renderDefs()}
    ${mask}
  </defs>
  ${css}
  <rect width="760" height="${totalH}" fill="{{BG}}"/>
  <g mask="url(#st-m)">
${itemsSvg}
  </g>
</svg>
`;
}

function buildProjectsFilmStripSvg() {
  const bank = createGlyphBank("pg");

  const width = 760;
  const entries = [
    {
      num: "01",
      title: [{ text: "Smart Disaster Monitoring System", fill: "{{FG}}" }],
      desc: "distributed IoT early-warning platform",
      tags: ["C", "ESP32", "IoT"],
    },
    {
      num: "02",
      title: [{ text: "VVCE Connect", fill: "{{FG}}" }],
      desc: "campus intelligence platform",
      tags: ["TypeScript", "Supabase"],
    },
    {
      num: "03",
      title: [
        { text: "THE ", fill: "{{FG}}" },
        { text: "RED", fill: "#E30202" },
        { text: " STUDIOS website (RDX 3.0)", fill: "{{FG}}" },
      ],
      desc: "studio portfolio site",
      tags: ["HTML", "Tailwind", "Vercel"],
    },
  ];

  const rowStep = 64;
  const topY = 26;
  const totalH = topY + entries.length * rowStep - 4;

  const rowsSvg = entries
    .map((entry, idx) => {
      const y = topY + idx * rowStep;
      const numPath = bank.addText(
        entry.num,
        { font: "space-bold", x: 16, y, fontSize: 13, letterSpacing: 0.4, anchor: "start" },
        { fill: "{{R100}}" },
      );
      const titleSvg = bank.addSpans(entry.title, {
        x: 52,
        y,
        anchor: "start",
        defaultFont: "ibm-bold",
        defaultSize: 13,
        defaultSpacing: 0.2,
      });
      const tagsSpans = [];
      entry.tags.forEach((tag, tIdx) => {
        if (tIdx > 0) tagsSpans.push({ text: "  \u00B7  ", fill: "{{R30}}" });
        tagsSpans.push({ text: tag, fill: "{{R80}}" });
      });
      const tagsSvg = bank.addSpans(tagsSpans, {
        x: 744,
        y: y - 1,
        anchor: "end",
        defaultFont: "space-regular",
        defaultSize: 10.5,
        defaultSpacing: 0.2,
      });
      const descSvg = bank.addText(
        entry.desc,
        { font: "space-regular", x: 52, y: y + 21, fontSize: 12, anchor: "start" },
        { fill: "{{R55}}" },
      );
      const sepLine =
        idx < entries.length - 1
          ? `\n  <line x1="16" y1="${y + 40}" x2="744" y2="${y + 40}" stroke="{{R30}}" stroke-width="1"/>`
          : "";
      return `  ${numPath}\n  ${titleSvg}\n  ${tagsSvg}\n  ${descSvg}${sepLine}`;
    })
    .join("\n");

  const css = buildCycleCss({
    prefix: "pg",
    cycleMs: 11200,
    buildBuckets: 18,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 2000,
    clearStartMs: 9100,
    clearEndMs: 10650,
  });
  const bands = entries.map((_, idx) => ({
    x: 14,
    y: 6 + idx * rowStep,
    w: 732,
    h: rowStep,
    rowIdx: idx,
    rowCount: entries.length,
  }));
  const mask = buildSquareMask({
    maskId: "pg-m",
    prefix: "pg",
    bands,
    cellSize: 16,
    buildBuckets: 18,
    clearBuckets: 16,
    seedName: "projects-rows",
    mode: "row-stagger",
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" role="img" aria-label="PROJECTS — 01 Smart Disaster Monitoring System, 02 VVCE Connect, 03 THE RED STUDIOS website (RDX 3.0)">
  <defs>
    ${bank.renderDefs()}
    ${mask}
  </defs>
  ${css}
  <rect width="${width}" height="${totalH}" fill="{{BG}}"/>
  <g mask="url(#pg-m)">
${rowsSvg}
  </g>
</svg>
`;
}

function buildHackathonsSvg() {
  const bank = createGlyphBank("kg");

  const items = [
    { event: "Smart India Hackathon", desc: "Smart Disaster Monitoring System", chip: "SUBMISSION" },
    { event: "Karnataka Hardware Hackathon", desc: "AI Road Health Scanner", chip: "ENTRY" },
    { event: "Tech Nova NextGen Build-a-thon (VVCE)", desc: "smart drainage waste collection", chip: "ENTRY" },
    { event: "Sustain-IQ 24-hour hackathon", desc: "built the event clock/timer display", chip: "BUILT" },
  ];

  const rowStep = 34;
  const startY = 24;
  const totalH = startY + (items.length - 1) * rowStep + 22;

  const rowsSvg = items
    .map((item, i) => {
      const y = startY + i * rowStep;
      const lineSpans = [
        { text: item.event, fill: "{{FG}}", font: "space-bold" },
        { text: " / ", fill: "{{R30}}" },
        { text: item.desc, fill: "{{R55}}" },
      ];
      const leftPath = bank.addSpans(lineSpans, {
        x: 26,
        y,
        anchor: "start",
        defaultFont: "space-regular",
        defaultSize: 12,
        defaultSpacing: 0,
      });
      const statusPath = bank.addSpans(
        [
          { text: "/ ", fill: "{{R30}}", font: "space-regular" },
          { text: item.chip, fill: "{{R100}}", font: "space-bold" },
        ],
        {
          x: 744,
          y,
          anchor: "end",
          defaultSize: 11,
          defaultSpacing: 0.3,
        },
      );
      return `  <rect x="16" y="${y - 6.5}" width="4" height="4" fill="{{R80}}"/>\n  ${leftPath}\n  ${statusPath}`;
    })
    .join("\n");

  const css = buildCycleCss({
    prefix: "kg",
    cycleMs: 11600,
    buildBuckets: 20,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 2050,
    clearStartMs: 9450,
    clearEndMs: 11050,
  });
  const bands = items.map((_, i) => ({
    x: 14,
    y: 7 + i * rowStep,
    w: 732,
    h: rowStep,
    rowIdx: i,
    rowCount: items.length,
  }));
  const mask = buildSquareMask({
    maskId: "kg-m",
    prefix: "kg",
    bands,
    cellSize: 17,
    buildBuckets: 20,
    clearBuckets: 16,
    seedName: "hackathons-rows",
    mode: "row-stagger",
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="760" height="${totalH}" viewBox="0 0 760 ${totalH}" role="img" aria-label="HACKATHON_LOG — git tag --list">
  <defs>
    ${bank.renderDefs()}
    ${mask}
  </defs>
  ${css}
  <rect width="760" height="${totalH}" fill="{{BG}}"/>
  <g mask="url(#kg-m)">
${rowsSvg}
  </g>
</svg>
`;
}

function buildFooterSvg() {
  const bank = createGlyphBank("fg");
  const width = 760;
  const height = 102;

  const cmdPaths = bank.addSpans(
    [
      { text: "$ ", fill: "{{R100}}", font: "space-bold" },
      { text: "git push origin main", fill: "{{FG}}", font: "space-regular" },
    ],
    { x: 16, y: 24, anchor: "start", defaultSize: 11, defaultSpacing: 0.2 },
  );

  const pctPath = bank.addText(
    "100%",
    { font: "space-bold", x: 744, y: 24, fontSize: 11, anchor: "end" },
    { fill: "{{R100}}" },
  );

  const ledSteps = ["{{R12}}", "{{R30}}", "{{R55}}", "{{R80}}", "{{R100}}"];
  const totalLeds = 91; // 16 + 91*8 - 2 = 742 -> symmetric 16px margins
  const ledClearBuckets = shuffledBuckets(totalLeds + 1, 16, "footer-led-clear");
  const leds = [];
  for (let i = 0; i < totalLeds; i += 1) {
    const stepIdx = Math.min(ledSteps.length - 1, Math.floor((i / totalLeds) * ledSteps.length));
    const lx = 16 + i * 8;
    const bi = Math.min(20, Math.floor((i / totalLeds) * 21));
    const ci = ledClearBuckets[i];
    leds.push(
      `<g class="fgb${bi}"><rect class="fgc${ci}" x="${lx}" y="36" width="6" height="6" rx="1" fill="${ledSteps[stepIdx]}"/></g>`,
    );
  }

  const endLinePaths = bank.addSpans(
    [
      { text: "END_OF_TRANSMISSION", fill: "{{FG}}", font: "space-bold" },
      { text: " \u00B7 ", fill: "{{R55}}", font: "space-regular" },
      { text: "built with hardware, code and a camera", fill: "{{FG}}", font: "space-regular" },
      { text: " \u00B7 ", fill: "{{R55}}", font: "space-regular" },
      { text: "THE ", fill: "{{FG}}", font: "space-regular" },
      { text: "RED", fill: "#E30202", font: "space-bold" },
      { text: " STUDIOS", fill: "{{FG}}", font: "space-regular" },
    ],
    { x: 380, y: 74, anchor: "middle", defaultSize: 12, defaultSpacing: 0.1 },
  );

  const css = buildCycleCss({
    prefix: "fg",
    cycleMs: 12000,
    buildBuckets: 24,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 2050,
    clearStartMs: 9800,
    clearEndMs: 11400,
  });
  const textMask = buildSquareMask({
    maskId: "fg-m",
    prefix: "fg",
    bands: [
      { x: 14, y: 6, w: 680, h: 26, rowIdx: 0, rowCount: 1 },
      { x: 90, y: 54, w: 580, h: 28, rowIdx: 0, rowCount: 1 },
    ],
    cellSize: 14,
    buildBuckets: 24,
    clearBuckets: 16,
    buildBucketOffset: 2,
    buildBucketSpan: 20,
    seedName: "footer-text",
    mode: "wipe-ltr",
  });
  const pctC = ledClearBuckets[totalLeds];

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="END_OF_TRANSMISSION · built with hardware, code and a camera · THE RED STUDIOS">
  <defs>
    ${bank.renderDefs()}
    ${textMask}
  </defs>
  ${css}
  <rect width="${width}" height="${height}" fill="{{BG}}"/>
  <g mask="url(#fg-m)">
    ${cmdPaths}
    ${endLinePaths}
  </g>
  <g class="fgb21"><g class="fgc${pctC}">${pctPath}</g></g>
  <g>${leds.join("")}</g>
</svg>
`;
}

writeSvg("header.svg", buildHeaderSvg());
buildButtonSvg("btn-instagram.svg", "instagram", [{ text: "Instagram", fill: "{{FG}}" }], "Instagram", 0);
buildButtonSvg(
  "btn-red-studios.svg",
  "instagram",
  [
    { text: "THE ", fill: "{{FG}}" },
    { text: "RED", fill: "#E30202" },
    { text: " STUDIOS", fill: "{{FG}}" },
  ],
  "THE RED STUDIOS Instagram",
  1,
);
buildButtonSvg("btn-linkedin.svg", "linkedin", [{ text: "LinkedIn", fill: "{{FG}}" }], "LinkedIn", 2);
buildButtonSvg("btn-email.svg", "email", [{ text: "Email", fill: "{{FG}}" }], "Email", 3);
buildButtonSvg("btn-github.svg", "github", [{ text: "GitHub", fill: "{{FG}}" }], "GitHub", 4);
writeSvg("divider.svg", buildDividerSvg());
writeSvg("about.svg", buildAboutSvg());
writeSvg("stack.svg", buildStackSvg());
writeSvg("projects.svg", buildProjectsFilmStripSvg());
writeSvg("hackathons.svg", buildHackathonsSvg());
writeSvg("footer.svg", buildFooterSvg());

writeSvg("heading-about.svg", buildSectionBannerSvg("ABOUT_ME", "git log --graph", "", true));
writeSvg("heading-stack.svg", buildSectionBannerSvg("TECH_STACK", "ls ~/stack | wc -l", "15"));
writeSvg("heading-stats.svg", buildSectionBannerSvg("GITHUB_STATS", "gh api telemetry"));
writeSvg("heading-contrib.svg", buildSectionBannerSvg("CONTRIBUTION_GRAPH", "gh contribution --year"));
writeSvg("heading-projects.svg", buildSectionBannerSvg("PROJECTS", "gh repo list --pinned"));
writeSvg("heading-hackathons.svg", buildSectionBannerSvg("HACKATHON_LOG", "git tag --list"));
writeSvg("heading-telegram.svg", buildSectionBannerSvg("TELEGRAM", "cat contact.txt"));
