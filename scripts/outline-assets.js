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
const { textToPathElement, createGlyphBank } = require("./text-to-path");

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

function buildHeaderSvg() {
  const bank = createGlyphBank("hg");
  const heroPath = textToPathElement(
    "CHRIS",
    { font: "ibm-bold", x: 500, y: 116, fontSize: 64, letterSpacing: 14, anchor: "middle", precision: 2 },
    { id: "hero-name", class: "name-fade", fill: "#EFE3CC" },
  );

  const subtitlePaths = bank.addSpans(
    [
      { text: "ECE \u00B7 EMBEDDED \u00B7 CREATIVE STUDIO \u00B7 THE ", fill: "#EFE3CC" },
      { text: "RED", fill: "#C0392B", font: "space-bold" },
      { text: " STUDIOS", fill: "#EFE3CC" },
    ],
    { x: 500, y: 166, anchor: "middle", defaultFont: "space-regular", defaultSize: 11.5, defaultSpacing: 1.8 },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="240" viewBox="0 0 1000 240" role="img" aria-label="CHRIS — ECE · EMBEDDED · CREATIVE STUDIO · THE RED STUDIOS">
  <defs>
    <radialGradient id="bg-aura" cx="50%" cy="48%" r="55%">
      <stop offset="0%" stop-color="{{BORDER}}" stop-opacity="0.42"/>
      <stop offset="55%" stop-color="#261110" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="name-aura" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="{{ACCENT}}" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="{{BORDER}}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass-fill" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1E1513" stop-opacity="0.72"/>
      <stop offset="45%" stop-color="#14100E" stop-opacity="0.64"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.78"/>
    </linearGradient>
    <pattern id="hud-grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="{{BORDER}}" stroke-width="0.5" stroke-opacity="0.24"/>
    </pattern>
    <filter id="gold-glow" x="-15%" y="-15%" width="130%" height="130%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="red-neon-pulse" x="-20%" y="-40%" width="140%" height="180%">
      <feFlood flood-color="{{ACCENT}}" flood-opacity="1" result="red"/>
      <feComposite in="red" in2="SourceAlpha" operator="in" result="redMask"/>
      <feGaussianBlur in="redMask" stdDeviation="11" result="outerBlur"/>
      <feGaussianBlur in="redMask" stdDeviation="3.5" result="innerBlur"/>
      <feMerge result="combinedBlur"><feMergeNode in="outerBlur"/><feMergeNode in="innerBlur"/></feMerge>
      <feComposite in="combinedBlur" in2="SourceAlpha" operator="out"/>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <style>
    .trace-long { stroke-dasharray: 334; stroke-dashoffset: 334; animation: drawLong 9s ease-in-out infinite; }
    .trace-mid { stroke-dasharray: 178; stroke-dashoffset: 178; animation: drawMid 9s ease-in-out infinite; }
    .trace-short { stroke-dasharray: 104; stroke-dashoffset: 104; animation: drawShort 9s ease-in-out infinite; }
    .trace-center { stroke-dasharray: 170; stroke-dashoffset: 170; animation: drawCenter 9s ease-in-out infinite; }
    .trace-nodes { opacity: 0.25; animation: nodesPulse 9s ease-in-out infinite; }
    .name-fade { opacity: 0.2; animation: nameReveal 9s ease-in-out infinite; }
    .name-glow { opacity: 0.15; animation: redNeonPulse 9s ease-in-out infinite; }

    @keyframes drawLong {
      0%   { stroke-dashoffset: 334; opacity: 0.35; }
      20%  { stroke-dashoffset: 0;   opacity: 1; }
      86%  { stroke-dashoffset: 0;   opacity: 1; }
      94%  { stroke-dashoffset: 0;   opacity: 0.25; }
      100% { stroke-dashoffset: 334; opacity: 0.25; }
    }
    @keyframes drawMid {
      0%, 4% { stroke-dashoffset: 178; opacity: 0.25; }
      22%    { stroke-dashoffset: 0;   opacity: 1; }
      86%    { stroke-dashoffset: 0;   opacity: 1; }
      94%    { stroke-dashoffset: 0;   opacity: 0.2; }
      100%   { stroke-dashoffset: 178; opacity: 0.2; }
    }
    @keyframes drawShort {
      0%, 2% { stroke-dashoffset: 104; opacity: 0.25; }
      18%    { stroke-dashoffset: 0;   opacity: 1; }
      86%    { stroke-dashoffset: 0;   opacity: 1; }
      94%    { stroke-dashoffset: 0;   opacity: 0.2; }
      100%   { stroke-dashoffset: 104; opacity: 0.2; }
    }
    @keyframes drawCenter {
      0%, 6% { stroke-dashoffset: 170; opacity: 0.25; }
      24%    { stroke-dashoffset: 0;   opacity: 1; }
      86%    { stroke-dashoffset: 0;   opacity: 1; }
      94%    { stroke-dashoffset: 0;   opacity: 0.2; }
      100%   { stroke-dashoffset: 170; opacity: 0.2; }
    }
    @keyframes nodesPulse {
      0%, 16%   { opacity: 0.25; }
      26%, 86%  { opacity: 1; }
      94%, 100% { opacity: 0.2; }
    }
    @keyframes nameReveal {
      0%        { opacity: 0.2; }
      20%, 86%  { opacity: 1; }
      94%, 100% { opacity: 0.2; }
    }
    @keyframes redNeonPulse {
      0%        { opacity: 0.15; }
      22%       { opacity: 0.65; }
      42%       { opacity: 1; }
      58%       { opacity: 0.45; }
      74%       { opacity: 0.95; }
      86%       { opacity: 0.6; }
      94%, 100% { opacity: 0.15; }
    }
    @media (prefers-reduced-motion: reduce) {
      .trace-long, .trace-mid, .trace-short, .trace-center, .trace-nodes, .name-fade, .name-glow {
        animation: none !important;
        stroke-dashoffset: 0 !important;
      }
      .trace-long, .trace-mid, .trace-short, .trace-center, .trace-nodes, .name-fade { opacity: 1 !important; }
      .name-glow { opacity: 0.8 !important; }
    }
  </style>

  <rect width="1000" height="240" fill="#0F0D0C"/>
  <rect width="1000" height="240" fill="url(#bg-aura)"/>

  <rect x="36" y="24" width="928" height="192" rx="3" fill="url(#glass-fill)" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="36" y="24" width="928" height="192" rx="3" fill="url(#hud-grid)" opacity="0.65"/>
  <rect x="44" y="32" width="912" height="176" rx="2" fill="none" stroke="#8a8a8a" stroke-opacity="0.14" stroke-width="1"/>
  <line x1="56" y1="25" x2="944" y2="25" stroke="#EFE3CC" stroke-opacity="0.09" stroke-width="1"/>

  <g stroke="#8a8a8a" stroke-opacity="0.35" stroke-width="1">
    <line x1="48" y1="120" x2="64" y2="120"/><line x1="936" y1="120" x2="952" y2="120"/>
    <line x1="500" y1="24" x2="500" y2="31"/><line x1="500" y1="209" x2="500" y2="216"/>
  </g>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 16 44 L 16 12 L 48 12"/><path d="M 952 12 L 984 12 L 984 44"/>
    <path d="M 16 196 L 16 228 L 48 228"/><path d="M 952 228 L 984 228 L 984 196"/>
  </g>
  <g fill="none" stroke="#D4A62A" stroke-width="1" stroke-opacity="0.55">
    <path d="M 24 36 L 24 20 L 40 20"/><path d="M 960 20 L 976 20 L 976 36"/>
    <path d="M 24 204 L 24 220 L 40 220"/><path d="M 960 220 L 976 220 L 976 204"/>
  </g>

  <g fill="none" stroke="#D4A62A" stroke-linecap="round" stroke-linejoin="round" filter="url(#gold-glow)">
    <path class="trace-long" stroke-width="1.3" d="M 54 16 L 220 16 L 236 32 L 380 32"/>
    <path class="trace-long" stroke-width="1.3" d="M 946 16 L 780 16 L 764 32 L 620 32"/>
    <path class="trace-long" stroke-width="1.3" d="M 54 224 L 220 224 L 236 208 L 380 208"/>
    <path class="trace-long" stroke-width="1.3" d="M 946 224 L 780 224 L 764 208 L 620 208"/>
    <path class="trace-mid" stroke-width="1" stroke-opacity="0.75" d="M 88 24 L 160 24 L 172 36 L 260 36"/>
    <path class="trace-mid" stroke-width="1" stroke-opacity="0.75" d="M 912 24 L 840 24 L 828 36 L 740 36"/>
    <path class="trace-mid" stroke-width="1" stroke-opacity="0.75" d="M 88 216 L 160 216 L 172 204 L 260 204"/>
    <path class="trace-mid" stroke-width="1" stroke-opacity="0.75" d="M 912 216 L 840 216 L 828 204 L 740 204"/>
    <path class="trace-short" stroke-width="1.2" d="M 20 50 L 20 96 L 36 112 L 36 146"/>
    <path class="trace-short" stroke-width="1.2" d="M 980 50 L 980 96 L 964 112 L 964 146"/>
    <path class="trace-center" stroke-width="1.1" d="M 420 20 L 456 20 L 466 30 L 534 30 L 544 20 L 580 20"/>
    <path class="trace-center" stroke-width="1.1" d="M 420 220 L 456 220 L 466 210 L 534 210 L 544 220 L 580 220"/>
  </g>

  <g class="trace-nodes" fill="#D4A62A" filter="url(#gold-glow)">
    <circle cx="380" cy="32" r="2.3"/><circle cx="620" cy="32" r="2.3"/>
    <circle cx="380" cy="208" r="2.3"/><circle cx="620" cy="208" r="2.3"/>
    <circle cx="260" cy="36" r="1.8"/><circle cx="740" cy="36" r="1.8"/>
    <circle cx="260" cy="204" r="1.8"/><circle cx="740" cy="204" r="1.8"/>
    <circle cx="36" cy="146" r="2"/><circle cx="964" cy="146" r="2"/>
    <circle cx="420" cy="20" r="1.8"/><circle cx="580" cy="20" r="1.8"/>
    <circle cx="420" cy="220" r="1.8"/><circle cx="580" cy="220" r="1.8"/>
  </g>

  <ellipse class="name-fade" cx="500" cy="100" rx="220" ry="42" fill="url(#name-aura)"/>

  <!-- Hero name path (re-run npm run outline after editing scripts/outline-assets.js) -->
  ${heroPath}
  <use href="#hero-name" xlink:href="#hero-name" class="name-glow" filter="url(#red-neon-pulse)"/>

  <g class="name-fade">
    <rect x="170" y="146" width="660" height="32" rx="2" fill="#161110" fill-opacity="0.86" stroke="{{BORDER}}" stroke-width="1"/>
    <line x1="170" y1="146" x2="170" y2="178" stroke="{{ACCENT}}" stroke-width="2"/>
    <line x1="830" y1="146" x2="830" y2="178" stroke="#2A7F9E" stroke-width="2"/>
    <rect x="174" y="150" width="3" height="3" fill="#D4A62A"/>
    <rect x="823" y="171" width="3" height="3" fill="#D4A62A"/>
    ${subtitlePaths}
  </g>
</svg>
`;
}

function buildAboutSvg() {
  const bank = createGlyphBank("ag");
  const titleBar = bank.addText(
    "chris@redstudios:~/about",
    { font: "space-regular", x: 500, y: 42, fontSize: 12, letterSpacing: 0.6, anchor: "middle" },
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

  const rowsSvg = rows
    .map((r, i) => {
      const y = 94 + i * 30;
      const keyPath = bank.addText(
        r.key,
        { font: "space-bold", x: 68, y, fontSize: 12.5, letterSpacing: 0.4, anchor: "start" },
        { fill: "#D4A62A" },
      );
      const sepPath = bank.addText(
        ":",
        { font: "space-bold", x: 176, y, fontSize: 12.5, anchor: "start" },
        { fill: "#8a8a8a" },
      );
      const valPaths = bank.addSpans(r.spans, {
        x: 198,
        y,
        anchor: "start",
        defaultFont: "space-regular",
        defaultSize: 12.5,
        defaultSpacing: 0,
      });
      const dotSvg = r.statusDot
        ? `\n  <circle cx="294" cy="${y - 4}" r="4.5" fill="#5FB36B" fill-opacity="0.25" filter="url(#green-glow)"/>\n  <circle cx="294" cy="${y - 4}" r="3.6" fill="#5FB36B" filter="url(#green-glow)"/>`
        : "";
      return `  ${keyPath}\n  ${sepPath}\n  ${valPaths}${dotSvg}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="360" viewBox="0 0 1000 360" role="img" aria-label="chris@redstudios:~/about — Chris profile terminal">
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

  <rect width="1000" height="360" fill="#0F0D0C"/>
  <rect width="1000" height="360" fill="url(#term-aura)"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 16 42 L 16 12 L 46 12"/><path d="M 954 12 L 984 12 L 984 42"/>
    <path d="M 16 318 L 16 348 L 46 348"/><path d="M 954 348 L 984 348 L 984 318"/>
  </g>
  <g fill="none" stroke="#D4A62A" stroke-width="1" stroke-opacity="0.35">
    <path d="M 22 120 L 22 165 L 36 179"/><path d="M 978 120 L 978 165 L 964 179"/>
  </g>
  <g fill="#D4A62A" fill-opacity="0.5">
    <circle cx="22" cy="120" r="1.8"/><circle cx="978" cy="120" r="1.8"/>
  </g>

  <rect x="36" y="20" width="928" height="320" rx="6" fill="url(#term-glass)" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="36" y="20" width="928" height="320" rx="6" fill="url(#term-grid)" opacity="0.55"/>

  <path d="M 36 26 Q 36 20 42 20 L 958 20 Q 964 20 964 26 L 964 56 L 36 56 Z" fill="url(#titlebar-fill)"/>
  <line x1="36" y1="56" x2="964" y2="56" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="48" y1="21" x2="952" y2="21" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <circle cx="60" cy="38" r="5.5" fill="{{ACCENT}}"/>
  <circle cx="80" cy="38" r="5.5" fill="#D4A62A"/>
  <circle cx="100" cy="38" r="5.5" fill="#5FB36B"/>
  ${titleBar}

${rowsSvg}

  <line x1="68" y1="324" x2="932" y2="324" stroke="{{BORDER}}" stroke-width="1" stroke-opacity="0.55"/>
  <rect x="68" y="323" width="36" height="2" fill="{{ACCENT}}"/>
  <rect x="914" y="323" width="18" height="2" fill="#D4A62A"/>
</svg>
`;
}

function buildLanesSvg() {
  const bank = createGlyphBank("lg");
  const engHeading = bank.addText(
    "ENGINEER",
    { font: "ibm-bold", x: 72, y: 56, fontSize: 20, letterSpacing: 3.5, anchor: "start" },
    { fill: "#EFE3CC" },
  );
  const studioHeading = bank.addText(
    "STUDIO",
    { font: "ibm-bold", x: 550, y: 56, fontSize: 20, letterSpacing: 3.5, anchor: "start" },
    { fill: "#EFE3CC" },
  );

  const engPills = [
    { label: "Embedded systems", x: 56, y: 88, w: 158 },
    { label: "C", x: 226, y: 88, w: 48 },
    { label: "Python", x: 286, y: 88, w: 80 },
    { label: "MATLAB", x: 56, y: 128, w: 84 },
    { label: "IoT", x: 152, y: 128, w: 60 },
  ]
    .map(
      (p) =>
        `    <rect x="${p.x}" y="${p.y}" width="${p.w}" height="28" rx="3" fill="#D4A62A" fill-opacity="0.08" stroke="#D4A62A" stroke-opacity="0.48" stroke-width="1"/>\n    ${bank.addText(
          p.label,
          { font: "space-regular", x: p.x + p.w / 2, y: p.y + 18, fontSize: 12, anchor: "middle" },
          { fill: "#EFE3CC" },
        )}`,
    )
    .join("\n");

  const redPill = `    <rect x="534" y="88" width="166" height="28" rx="3" fill="#C0392B" fill-opacity="0.14" stroke="#C0392B" stroke-opacity="0.68" stroke-width="1"/>
    ${bank.addSpans(
      [
        { text: "RED", fill: "#C0392B", font: "space-bold" },
        { text: " (photo/video)", fill: "#EFE3CC" },
      ],
      { x: 617, y: 106, anchor: "middle", defaultFont: "space-regular", defaultSize: 11.5 },
    )}`;

  const cyanPill = `    <rect x="712" y="88" width="198" height="28" rx="3" fill="#2A7F9E" fill-opacity="0.16" stroke="#2A7F9E" stroke-opacity="0.72" stroke-width="1"/>
    ${bank.addSpans(
      [
        { text: "CYAN", fill: "#2A7F9E", font: "space-bold" },
        { text: " (digital design)", fill: "#EFE3CC" },
      ],
      { x: 811, y: 106, anchor: "middle", defaultFont: "space-regular", defaultSize: 11.5 },
    )}`;

  const aePill = `    <rect x="534" y="128" width="136" height="28" rx="3" fill="#C0392B" fill-opacity="0.12" stroke="#C0392B" stroke-opacity="0.58" stroke-width="1"/>
    ${bank.addText(
      "After Effects",
      { font: "space-regular", x: 602, y: 146, fontSize: 12, anchor: "middle" },
      { fill: "#EFE3CC" },
    )}`;

  const canvaPill = `    <rect x="682" y="128" width="76" height="28" rx="3" fill="#2A7F9E" fill-opacity="0.14" stroke="#2A7F9E" stroke-opacity="0.65" stroke-width="1"/>
    ${bank.addText(
      "Canva",
      { font: "space-regular", x: 720, y: 146, fontSize: 12, anchor: "middle" },
      { fill: "#EFE3CC" },
    )}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="200" viewBox="0 0 1000 200" role="img" aria-label="Lanes — ENGINEER: Embedded systems, C, Python, MATLAB, IoT | STUDIO: RED (photo/video), CYAN (digital design), After Effects, Canva">
  <defs>
    <radialGradient id="gold-aura" cx="25%" cy="50%" r="42%">
      <stop offset="0%" stop-color="#D4A62A" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="red-aura" cx="75%" cy="50%" r="42%">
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

  <rect width="1000" height="200" fill="#0F0D0C"/>
  <rect width="1000" height="200" fill="url(#gold-aura)"/>
  <rect width="1000" height="200" fill="url(#red-aura)"/>

  <line x1="500" y1="24" x2="500" y2="176" stroke="{{BORDER}}" stroke-width="1" stroke-opacity="0.55"/>
  <line x1="490" y1="100" x2="510" y2="100" stroke="#8a8a8a" stroke-width="1" stroke-opacity="0.5"/>
  <circle cx="500" cy="100" r="2.5" fill="#D4A62A"/>

  <g>
    <rect x="32" y="18" width="458" height="164" rx="4" fill="none" stroke="#D4A62A" stroke-opacity="0.24" stroke-width="1.5" filter="url(#glow-gold)"/>
    <rect x="32" y="18" width="458" height="164" rx="4" fill="url(#glass-gold)" stroke="{{BORDER}}" stroke-width="1"/>
    <rect x="32" y="18" width="458" height="164" rx="4" fill="url(#lane-grid)"/>
    <line x1="46" y1="19" x2="476" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#glow-gold)">
      <path d="M 24 40 L 24 12 L 52 12"/><path d="M 470 12 L 496 12 L 496 40"/>
      <path d="M 24 160 L 24 188 L 52 188"/><path d="M 470 188 L 496 188 L 496 160"/>
    </g>
    <g fill="none" stroke="#D4A62A" stroke-opacity="0.4" stroke-width="1">
      <path d="M 350 166 L 430 166 L 444 152 L 474 152"/>
    </g>
    <circle cx="350" cy="166" r="1.8" fill="#D4A62A" fill-opacity="0.65"/>
    <circle cx="474" cy="152" r="1.8" fill="#D4A62A" fill-opacity="0.65"/>
    <rect x="56" y="38" width="4" height="22" rx="1" fill="#D4A62A" filter="url(#glow-gold)"/>
    ${engHeading}
    <line x1="56" y1="72" x2="466" y2="72" stroke="#D4A62A" stroke-opacity="0.28" stroke-width="1"/>
${engPills}
  </g>

  <g>
    <rect x="510" y="18" width="458" height="164" rx="4" fill="none" stroke="{{ACCENT}}" stroke-opacity="0.30" stroke-width="1.5" filter="url(#glow-red)"/>
    <rect x="510" y="18" width="458" height="164" rx="4" fill="url(#glass-red)" stroke="{{BORDER}}" stroke-width="1"/>
    <rect x="510" y="18" width="458" height="164" rx="4" fill="url(#lane-grid)"/>
    <line x1="524" y1="19" x2="954" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <g fill="none" stroke="{{ACCENT}}" stroke-width="2" stroke-linecap="square" filter="url(#glow-red)">
      <path d="M 504 40 L 504 12 L 530 12"/><path d="M 948 12 L 976 12 L 976 40"/>
      <path d="M 504 160 L 504 188 L 530 188"/><path d="M 948 188 L 976 188 L 976 160"/>
    </g>
    <g fill="none" stroke="#2A7F9E" stroke-opacity="0.65" stroke-width="1">
      <path d="M 828 166 L 908 166 L 922 152 L 952 152"/>
    </g>
    <circle cx="828" cy="166" r="1.8" fill="#2A7F9E" fill-opacity="0.85"/>
    <circle cx="952" cy="152" r="1.8" fill="#2A7F9E" fill-opacity="0.85"/>
    <rect x="534" y="38" width="4" height="22" rx="1" fill="{{ACCENT}}" filter="url(#glow-red)"/>
    ${studioHeading}
    <line x1="534" y1="72" x2="944" y2="72" stroke="{{ACCENT}}" stroke-opacity="0.35" stroke-width="1"/>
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

  // Top & bottom 35mm sprocket holes
  const sprockets = [];
  for (let x = 44; x <= 942; x += 34) {
    sprockets.push(`<rect x="${x}" y="20" width="14" height="10" rx="2" fill="#0F0D0C" stroke="{{BORDER}}" stroke-width="1"/>`);
    sprockets.push(`<rect x="${x}" y="200" width="14" height="10" rx="2" fill="#0F0D0C" stroke="{{BORDER}}" stroke-width="1"/>`);
  }

  const frames = [
    {
      num: "01",
      titleLines: [[{ text: "Smart Disaster", fill: "#EFE3CC" }], [{ text: "Monitoring System", fill: "#EFE3CC" }]],
      descLines: ["distributed IoT", "early-warning platform"],
    },
    {
      num: "02",
      titleLines: [[{ text: "VVCE Connect", fill: "#EFE3CC" }]],
      descLines: ["campus intelligence", "platform"],
    },
    {
      num: "03",
      titleLines: [
        [
          { text: "THE ", fill: "#EFE3CC" },
          { text: "RED", fill: "#C0392B" },
          { text: " STUDIOS", fill: "#EFE3CC" },
        ],
        [{ text: "website (RDX 3.0)", fill: "#EFE3CC" }],
      ],
      descLines: ["studio portfolio site"],
    },
  ];

  const framesSvg = frames
    .map((f, idx) => {
      const fx = 46 + idx * 308;
      const fw = 292;
      const tx = fx + 18;

      const numBadge = `
    <rect x="${tx}" y="58" width="34" height="20" rx="2" fill="#1D1612" stroke="#D4A62A" stroke-opacity="0.65" stroke-width="1"/>
    ${bank.addText(
      f.num,
      { font: "space-bold", x: tx + 17, y: 72, fontSize: 11.5, letterSpacing: 1.0, anchor: "middle" },
      { fill: "#D4A62A" },
    )}`;

      const titleSvg = f.titleLines
        .map((spans, li) =>
          bank.addSpans(spans, {
            x: tx,
            y: 102 + li * 20,
            anchor: "start",
            defaultFont: "ibm-bold",
            defaultSize: 15,
            defaultSpacing: 0.3,
          }),
        )
        .join("\n    ");

      const descSvg = f.descLines
        .map((line, li) =>
          bank.addText(
            line,
            { font: "space-regular", x: tx, y: 148 + li * 17, fontSize: 11.5, anchor: "start" },
            { fill: "#EFE3CC", "fill-opacity": "0.8" },
          ),
        )
        .join("\n    ");

      const dividerLine =
        idx < frames.length - 1
          ? `\n  <line x1="${fx + fw + 8}" y1="40" x2="${fx + fw + 8}" y2="190" stroke="{{BORDER}}" stroke-width="1"/>`
          : "";

      return `  <g>
    <rect x="${fx}" y="46" width="${fw}" height="138" rx="2" fill="#15110F" stroke="{{BORDER}}" stroke-width="1"/>
    ${numBadge}
    ${titleSvg}
    ${descSvg}
  </g>${dividerLine}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="230" viewBox="0 0 1000 230" role="img" aria-label="PROJECTS — 01 Smart Disaster Monitoring System, 02 VVCE Connect, 03 THE RED STUDIOS website (RDX 3.0)">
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

  <rect width="1000" height="230" fill="#0F0D0C"/>
  <rect width="1000" height="230" fill="url(#film-aura)"/>

  <!-- Brass HUD corner brackets -->
  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 16 38 L 16 12 L 42 12"/><path d="M 958 12 L 984 12 L 984 38"/>
    <path d="M 16 192 L 16 218 L 42 218"/><path d="M 958 218 L 984 218 L 984 192"/>
  </g>

  <!-- Film strip body -->
  <rect x="32" y="14" width="936" height="202" rx="3" fill="#120F0E" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="32" y1="38" x2="968" y2="38" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="32" y1="192" x2="968" y2="192" stroke="{{BORDER}}" stroke-width="1"/>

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
      { text: "HACKATHON_LOG", fill: "#EFE3CC", font: "ibm-bold", fontSize: 13, letterSpacing: 1.4 },
      { text: " / ", fill: "#8a8a8a", font: "space-regular", fontSize: 12.5 },
      { text: "MISSION_HISTORY", fill: "#D4A62A", font: "space-bold", fontSize: 12, letterSpacing: 1.2 },
    ],
    { x: 68, y: 40, anchor: "start" },
  );

  const items = [
    { event: "Smart India Hackathon", desc: "Smart Disaster Monitoring System", chip: "SUBMISSION" },
    { event: "Karnataka Hardware Hackathon", desc: "AI Road Health Scanner", chip: "ENTRY" },
    { event: "Tech Nova NextGen Build-a-thon (VVCE)", desc: "smart drainage waste collection", chip: "ENTRY" },
    { event: "Sustain-IQ 24-hour hackathon", desc: "built the event clock/timer display", chip: "BUILT" },
  ];

  const rowsSvg = items
    .map((item, i) => {
      const cy = 82 + i * 57;
      const ty = cy + 4;
      const sepY = 111 + i * 57;
      const evPath = bank.addText(
        item.event,
        { font: "space-bold", x: 68, y: ty, fontSize: 12, anchor: "start" },
        { fill: "#D4A62A" },
      );
      const colonPath = bank.addText(
        ":",
        { font: "space-regular", x: 386, y: ty, fontSize: 12, anchor: "start" },
        { fill: "#8a8a8a" },
      );
      const descPath = bank.addText(
        item.desc,
        { font: "space-regular", x: 404, y: ty, fontSize: 12, anchor: "start" },
        { fill: "#EFE3CC" },
      );
      const chipPath = bank.addText(
        item.chip,
        { font: "space-bold", x: 887, y: ty, fontSize: 11, letterSpacing: 1.0, anchor: "middle" },
        { fill: "#EFE3CC" },
      );
      const sepLine =
        i < items.length - 1
          ? `\n  <line x1="50" y1="${sepY}" x2="950" y2="${sepY}" stroke="{{BORDER}}" stroke-opacity="0.7" stroke-width="1"/>`
          : "";
      return `  <g>
    <circle cx="54" cy="${cy}" r="2.2" fill="#D4A62A"/>
    ${evPath}
    ${colonPath}
    ${descPath}
    <rect x="828" y="${cy - 12}" width="118" height="24" rx="3" fill="{{ACCENT}}" fill-opacity="0.14" stroke="{{ACCENT}}" stroke-width="1"/>
    ${chipPath}
  </g>${sepLine}`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="300" viewBox="0 0 1000 300" role="img" aria-label="HACKATHON_LOG / MISSION_HISTORY">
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

  <rect width="1000" height="300" fill="#0F0D0C"/>
  <rect width="1000" height="300" fill="url(#hack-aura)"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 16 40 L 16 12 L 44 12"/><path d="M 956 12 L 984 12 L 984 40"/>
    <path d="M 16 260 L 16 288 L 44 288"/><path d="M 956 288 L 984 288 L 984 260"/>
  </g>

  <rect x="32" y="18" width="936" height="264" rx="4" fill="url(#hack-glass)" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="32" y="18" width="936" height="264" rx="4" fill="url(#hack-grid)" opacity="0.55"/>
  <line x1="46" y1="19" x2="954" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <path d="M 32 22 Q 32 18 36 18 L 964 18 Q 968 18 968 22 L 968 54 L 32 54 Z" fill="#181211" fill-opacity="0.92"/>
  <line x1="32" y1="54" x2="968" y2="54" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="50" y="32" width="8" height="8" rx="1" fill="{{ACCENT}}" filter="url(#red-glow)"/>
  ${headerPaths}
  <g fill="none" stroke="#D4A62A" stroke-opacity="0.55" stroke-width="1">
    <path d="M 852 36 L 916 36 L 926 28 L 950 28"/>
  </g>
  <circle cx="950" cy="28" r="2" fill="#D4A62A"/>

${rowsSvg}
</svg>
`;
}

function buildFooterSvg() {
  const bank = createGlyphBank("fg");
  const headingPath = bank.addText(
    "END_OF_TRANSMISSION",
    { font: "ibm-bold", x: 500, y: 64, fontSize: 21, letterSpacing: 4.2, anchor: "middle" },
    { fill: "#EFE3CC", filter: "url(#gold-glow)" },
  );

  const taglinePaths = bank.addSpans(
    [
      { text: "Built with hardware, code and a camera \u00B7 THE ", fill: "#EFE3CC" },
      { text: "RED", fill: "#C0392B", font: "space-bold" },
      { text: " STUDIOS", fill: "#EFE3CC" },
    ],
    { x: 500, y: 112, anchor: "middle", defaultFont: "space-regular", defaultSize: 12, defaultSpacing: 1.0 },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="160" viewBox="0 0 1000 160" role="img" aria-label="END_OF_TRANSMISSION — Built with hardware, code and a camera · THE RED STUDIOS">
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

  <rect width="1000" height="160" fill="#0F0D0C"/>
  <rect width="1000" height="160" fill="url(#maroon-circuit)"/>
  <rect width="1000" height="160" fill="url(#footer-aura)"/>

  <rect x="36" y="18" width="928" height="124" rx="4" fill="url(#footer-glass)" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="50" y1="19" x2="950" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 16 38 L 16 12 L 42 12"/><path d="M 958 12 L 984 12 L 984 38"/>
    <path d="M 16 122 L 16 148 L 42 148"/><path d="M 958 148 L 984 148 L 984 122"/>
  </g>

  ${headingPath}

  <line x1="210" y1="84" x2="790" y2="84" stroke="url(#footer-line)" stroke-width="1.5" filter="url(#line-glow)"/>
  <circle cx="500" cy="84" r="2.2" fill="#D4A62A" filter="url(#gold-glow)"/>

  ${taglinePaths}
</svg>
`;
}

function buildTaglineSvg() {
  const bank = createGlyphBank("tg");
  const taglinePath = bank.addText(
    "WELCOME TO THE WORKSPACE",
    { font: "ibm-bold", x: 500, y: 33, fontSize: 18, letterSpacing: 3.2, anchor: "middle" },
    { fill: "#EFE3CC" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="52" viewBox="0 0 1000 52" role="img" aria-label="WELCOME TO THE WORKSPACE">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="1000" height="52" fill="#0F0D0C"/>
  <line x1="120" y1="26" x2="294" y2="26" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="706" y1="26" x2="880" y2="26" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="305" y="23" width="6" height="6" transform="rotate(45 308 26)" fill="#D4A62A"/>
  <rect x="689" y="23" width="6" height="6" transform="rotate(45 692 26)" fill="#D4A62A"/>
  ${taglinePath}
</svg>
`;
}

function buildLetsBuildSvg() {
  const bank = createGlyphBank("lb");
  const linePath = bank.addText(
    "Let's build something.",
    { font: "ibm-bold", x: 500, y: 33, fontSize: 18, letterSpacing: 1.8, anchor: "middle" },
    { fill: "#EFE3CC" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="52" viewBox="0 0 1000 52" role="img" aria-label="Let's build something.">
  <defs>
    ${bank.renderDefs()}
  </defs>
  <rect width="1000" height="52" fill="#0F0D0C"/>
  <line x1="150" y1="26" x2="324" y2="26" stroke="{{BORDER}}" stroke-width="1"/>
  <line x1="676" y1="26" x2="850" y2="26" stroke="{{BORDER}}" stroke-width="1"/>
  <rect x="335" y="23" width="6" height="6" transform="rotate(45 338 26)" fill="{{ACCENT}}"/>
  <rect x="659" y="23" width="6" height="6" transform="rotate(45 662 26)" fill="{{ACCENT}}"/>
  ${linePath}
</svg>
`;
}

writeSvg("header.svg", buildHeaderSvg());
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
