#!/usr/bin/env node
/**
 * Wraps a Platane/snk generated contribution snake SVG inside a
 * 1000x300 HUD / mission-control frame with corner brackets,
 * header strip, snake neon glow, and a synced bottom progress bar.
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank } = require("./text-to-path");
const themesConfig = require("./themes.json");

function resolveActiveTheme() {
  const explicit = (process.env.THEME || "").toLowerCase();
  if (explicit === "red" || explicit === "cyan") return explicit;
  try {
    const active = fs.readFileSync(path.resolve(__dirname, "..", "assets", "theme", "divider.svg"), "utf8");
    const cyan = fs.readFileSync(path.resolve(__dirname, "..", "assets", "cyan", "divider.svg"), "utf8");
    if (active === cyan) return "cyan";
  } catch {
    // Default to red if assets/theme is unavailable
  }
  return "red";
}

const themeName = resolveActiveTheme();
const theme = themesConfig.themes[themeName];

const inputPath = process.argv[2] || "dist/github-snake.svg";
const outputPath = process.argv[3] || "out/github-snake-hud.svg";

const raw = fs.readFileSync(inputPath, "utf8").trim();

// Strip optional XML declaration if present
const cleaned = raw.replace(/^<\?xml[^>]*\?>\s*/i, "");

const svgStart = cleaned.search(/<svg\b/i);
if (svgStart === -1 || !/<\/svg>\s*$/i.test(cleaned)) {
  throw new Error(`Invalid input SVG in ${inputPath}`);
}

const openTagMatch = cleaned.match(/<svg\b([^>]*)>/i);
if (!openTagMatch) {
  throw new Error("Could not parse <svg> opening tag");
}

const openAttrs = openTagMatch[1];
const viewBoxMatch = openAttrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
const widthMatch = openAttrs.match(/\bwidth\s*=\s*["']([^"']+)["']/i);
const heightMatch = openAttrs.match(/\bheight\s*=\s*["']([^"']+)["']/i);

const fallbackW = widthMatch ? parseFloat(widthMatch[1]) || 880 : 880;
const fallbackH = heightMatch ? parseFloat(heightMatch[1]) || 192 : 192;
const viewBox = viewBoxMatch ? viewBoxMatch[1] : `0 0 ${fallbackW} ${fallbackH}`;

// Extract inner body of the generated snake SVG
const innerBody = cleaned
  .slice(openTagMatch.index + openTagMatch[0].length)
  .replace(/<\/svg>\s*$/i, "");

// Read snake's total animation duration (ms) from its embedded CSS
const styleMatch = cleaned.match(/<style\b[^>]*>([\s\S]*?)<\/style>/i);
const cssText = styleMatch ? styleMatch[1] : cleaned;
const animDurationMatch =
  cssText.match(/animation\s*:[^;}]*?\b(\d+(?:\.\d+)?)ms\b/i) ||
  cssText.match(/\b(\d+(?:\.\d+)?)ms\b/i);

if (!animDurationMatch) {
  throw new Error("Could not find animation duration (ms) in generated snake SVG");
}

const durationMs = animDurationMatch[1];

const bank = createGlyphBank("rsg");
const headingPath = bank.addText(
  "CONTRIBUTION_GRAPH",
  { font: "ibm-bold", x: 80, y: 40, fontSize: 13, letterSpacing: 1.4, anchor: "start" },
  { fill: "#EFE3CC" },
);
const handlePath = bank.addText(
  "@Chz07yon",
  { font: "space-regular", x: 952, y: 40, fontSize: 12, anchor: "end" },
  { fill: "#D4A62A" },
);

const wrapped = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="300" viewBox="0 0 1000 300" role="img" aria-label="CONTRIBUTION_GRAPH — @Chz07yon">
  <defs>
    <radialGradient id="rs-aura" cx="50%" cy="52%" r="55%">
      <stop offset="0%" stop-color="${theme.border}" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rs-glass" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#171211" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.88"/>
    </linearGradient>
    <linearGradient id="rs-bar-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${theme.accent}"/>
      <stop offset="65%" stop-color="${theme.barMid}"/>
      <stop offset="100%" stop-color="#D4A62A"/>
    </linearGradient>
    <filter id="rs-gold-glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="rs-snake-glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="rs-bar-glow" x="-10%" y="-100%" width="120%" height="300%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <rect width="1000" height="300" fill="#0F0D0C"/>
  <rect width="1000" height="300" fill="url(#rs-aura)"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#rs-gold-glow)">
    <path d="M 16 40 L 16 12 L 44 12"/>
    <path d="M 956 12 L 984 12 L 984 40"/>
    <path d="M 16 260 L 16 288 L 44 288"/>
    <path d="M 956 288 L 984 288 L 984 260"/>
  </g>

  <rect x="32" y="18" width="936" height="264" rx="4" fill="url(#rs-glass)" stroke="${theme.border}" stroke-width="1"/>
  <line x1="46" y1="19" x2="954" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <path d="M 32 22 Q 32 18 36 18 L 964 18 Q 968 18 968 22 L 968 54 L 32 54 Z" fill="#181211" fill-opacity="0.92"/>
  <line x1="32" y1="54" x2="968" y2="54" stroke="${theme.border}" stroke-width="1"/>

  <g filter="url(#rs-gold-glow)">
    <path d="M 48 39 L 55 39 L 60 33 L 67 33" fill="none" stroke="#D4A62A" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="48" cy="39" r="2.2" fill="#D4A62A"/>
    <circle cx="67" cy="33" r="2.5" fill="none" stroke="#D4A62A" stroke-width="1.4"/>
  </g>
  ${headingPath}
  ${handlePath}

  <svg x="40" y="60" width="920" height="196" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">
    ${innerBody}
  </svg>

  <rect x="52" y="264" width="896" height="7" rx="3.5" fill="#181110" stroke="${theme.border}" stroke-width="1"/>
  <rect class="rs-progress-fill" x="53" y="265" width="894" height="5" rx="2.5" fill="url(#rs-bar-grad)" filter="url(#rs-bar-glow)"/>

  <style>
    .s {
      filter: url(#rs-snake-glow);
    }
    .rs-progress-fill {
      transform-box: fill-box;
      transform-origin: left center;
      transform: scaleX(0);
      animation: rsProgressFill ${durationMs}ms linear infinite;
    }
    @keyframes rsProgressFill {
      0%   { transform: scaleX(0); }
      100% { transform: scaleX(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      .rs-progress-fill,
      .c,
      .s,
      .u {
        animation: none !important;
      }
      .rs-progress-fill {
        transform: scaleX(1) !important;
      }
    }
  </style>
</svg>
`;

if (/<text\b|<script\b|<foreignObject\b/i.test(wrapped)) {
  throw new Error("Disallowed <text>, <script>, or <foreignObject> detected in output SVG");
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, wrapped, "utf8");

const bytes = Buffer.byteLength(wrapped, "utf8");
console.log(`Wrapped snake SVG written to ${outputPath} (${bytes} bytes, duration ${durationMs}ms)`);
if (bytes > 100 * 1024) {
  console.warn(`WARNING: Output exceeds 100 KB (${bytes} bytes)`);
}
