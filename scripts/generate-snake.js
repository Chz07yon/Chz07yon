#!/usr/bin/env node
/**
 * Single-snake contribution graph generator for Chz07yon/Chz07yon.
 *
 * Fetches GitHub contribution calendar data via GraphQL, routes one
 * segment-based snake from the first week across all active cells of the
 * grid, fades out each brass #D4A62A contribution cell on arrival, and emits
 * a self-contained 760px HUD SVG with outlined typography.
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank } = require("./text-to-path");
const themesConfig = require("./themes.json");

const USERNAME = process.env.GITHUB_USERNAME || "Chz07yon";
const OUTPUT_PATH = process.argv[2] || "out/github-snake-hud.svg";
const GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

// Calm linear pacing (~6 cells/sec, 165ms per grid step) clamped to [36s, 60s]
const STEP_DURATION_MS = 165;
const MIN_LOOP_MS = 36000;
const MAX_LOOP_MS = 60000;
const LOOP_DURATION_MS = 48000;
const ACTIVE_END_PCT = 86;
const FADE_START_PCT = 90;
const FADE_END_PCT = 95;
const MAX_SVG_BYTES = 150 * 1024;
const SNAKE_SEGMENTS = [
  { size: 11, rx: 3, opacity: 1 },
  { size: 9.4, rx: 2.5, opacity: 0.96 },
  { size: 8.4, rx: 2.3, opacity: 0.88 },
  { size: 7.4, rx: 2, opacity: 0.78 },
  { size: 6.2, rx: 1.8, opacity: 0.66 },
];

// Empty dark ink cell + 4-level brass (#D4A62A) intensity ramp
const EMPTY_CELL_FILL = "#161311";
const BRASS_LEVELS = {
  1: "#5A4614",
  2: "#82651C",
  3: "#AB8523",
  4: "#D4A62A",
};

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

function resolveActiveTheme(explicitTheme) {
  const candidate = (explicitTheme || process.env.THEME || "").toLowerCase();
  if (candidate === "red" || candidate === "cyan") return candidate;
  try {
    const active = fs.readFileSync(path.resolve(__dirname, "..", "assets", "theme", "divider.svg"), "utf8");
    const cyan = fs.readFileSync(path.resolve(__dirname, "..", "assets", "cyan", "divider.svg"), "utf8");
    if (active === cyan) return "cyan";
  } catch {
    // Default to red if assets/theme is unavailable
  }
  return "red";
}

const CALENDAR_QUERY = `
query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        weeks {
          contributionDays {
            date
            weekday
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

async function fetchCalendarWeeks(login, token) {
  const res = await fetch(GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "chz07yon-snake-generator",
    },
    body: JSON.stringify({ query: CALENDAR_QUERY, variables: { login } }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const rawWeeks =
    json.data &&
    json.data.user &&
    json.data.user.contributionsCollection &&
    json.data.user.contributionsCollection.contributionCalendar &&
    json.data.user.contributionsCollection.contributionCalendar.weeks;

  if (!Array.isArray(rawWeeks) || rawWeeks.length === 0) {
    throw new Error(`No contribution calendar weeks returned for "${login}".`);
  }

  return normalizeWeeks(rawWeeks);
}

function normalizeWeeks(rawWeeks) {
  return rawWeeks.map((week) => {
    const col = new Array(7).fill(null);
    for (const day of week.contributionDays || []) {
      const r = Number.isInteger(day.weekday) ? day.weekday : new Date(`${day.date}T00:00:00Z`).getUTCDay();
      if (r < 0 || r > 6) continue;
      const count = day.contributionCount || 0;
      let level = LEVEL_MAP[day.contributionLevel];
      if (level === undefined) {
        if (count <= 0) level = 0;
        else if (count <= 2) level = 1;
        else if (count <= 5) level = 2;
        else if (count <= 9) level = 3;
        else level = 4;
      }
      if (count > 0 && level === 0) level = 1;
      col[r] = { date: day.date, count, level };
    }
    return col;
  });
}

function buildEmptyWeeks(numCols = 53) {
  return Array.from({ length: numCols }, () =>
    Array.from({ length: 7 }, () => ({ date: "", count: 0, level: 0 })),
  );
}

/**
 * Finds lowest-cost orthogonal path from start to any cell in targetsSet,
 * routing around un-eaten higher-level contribution cells whenever possible.
 */
function findLowestCostPath(weeks, start, targetsSet, eatenSet) {
  const numCols = weeks.length;
  const numRows = 7;
  const startKey = `${start.c},${start.r}`;
  if (targetsSet.has(startKey)) {
    return [start];
  }

  const dist = new Map([[startKey, 0]]);
  const parent = new Map();
  const queue = [{ c: start.c, r: start.r, d: 0 }];
  const dirs = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];

  let bestTargetKey = null;
  let bestDist = Infinity;

  while (queue.length > 0) {
    let minIdx = 0;
    for (let i = 1; i < queue.length; i += 1) {
      if (queue[i].d < queue[minIdx].d) minIdx = i;
    }
    const cur = queue.splice(minIdx, 1)[0];
    const curKey = `${cur.c},${cur.r}`;
    if (cur.d > (dist.get(curKey) ?? Infinity)) continue;
    if (cur.d >= bestDist) break;

    if (targetsSet.has(curKey)) {
      bestTargetKey = curKey;
      bestDist = cur.d;
      break;
    }

    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc < 0 || nc >= numCols || nr < 0 || nr >= numRows) continue;
      const nKey = `${nc},${nr}`;
      const cell = weeks[nc] && weeks[nc][nr];
      const isUneatenHigher = cell && cell.level > 0 && !eatenSet.has(nKey) && !targetsSet.has(nKey);
      const stepCost = isUneatenHigher ? 1000 : 1;
      const nd = cur.d + stepCost;
      if (nd < (dist.get(nKey) ?? Infinity)) {
        dist.set(nKey, nd);
        parent.set(nKey, curKey);
        queue.push({ c: nc, r: nr, d: nd });
      }
    }
  }

  if (!bestTargetKey) return [start];

  const rev = [];
  let k = bestTargetKey;
  while (k && k !== startKey) {
    const [cStr, rStr] = k.split(",");
    rev.push({ c: Number(cStr), r: Number(rStr) });
    k = parent.get(k);
  }
  rev.push(start);
  rev.reverse();
  return rev;
}

/**
 * Routes a single orthogonal snake starting at week 0 that eats lower
 * contribution levels first (level 1 -> 2 -> 3 -> 4, and lower count first).
 */
function buildSingleSnakeRoute(weeks) {
  const numCols = weeks.length;
  const startPos = { c: 0, r: 0 };
  const endPos = { c: numCols - 1, r: 3 };
  const pathPts = [{ c: startPos.c, r: startPos.r }];
  let cur = { ...startPos };

  const eatenAtStep = new Map();
  const eatenSet = new Set();

  function appendSegment(segmentPts) {
    for (let i = 1; i < segmentPts.length; i += 1) {
      const prev = pathPts[pathPts.length - 1];
      const pt = segmentPts[i];
      if (pt.c !== prev.c || pt.r !== prev.r) {
        pathPts.push(pt);
        cur = { c: pt.c, r: pt.r };
      }
    }
  }

  for (let level = 1; level <= 4; level += 1) {
    const remaining = new Set();
    for (let c = 0; c < numCols; c += 1) {
      for (let r = 0; r < 7; r += 1) {
        const cell = weeks[c] && weeks[c][r];
        if (cell && cell.level === level) {
          remaining.add(`${c},${r}`);
        }
      }
    }

    while (remaining.size > 0) {
      const seg = findLowestCostPath(weeks, cur, remaining, eatenSet);
      appendSegment(seg);
      const arrivedKey = `${cur.c},${cur.r}`;
      remaining.delete(arrivedKey);
      if (!eatenSet.has(arrivedKey)) {
        eatenSet.add(arrivedKey);
        eatenAtStep.set(arrivedKey, pathPts.length - 1);
      }
    }
  }

  const exitSeg = findLowestCostPath(weeks, cur, new Set([`${endPos.c},${endPos.r}`]), eatenSet);
  appendSegment(exitSeg);

  return {
    path: pathPts,
    eatenAtStep,
    eatenCount: eatenAtStep.size,
  };
}

function fmtPct(p, decimals = 2) {
  return Number(p.toFixed(decimals));
}

function buildSegmentKeyframes(animName, routePath, segLag, gridX, gridY, pitch, pctDecimals = 2) {
  const totalSteps = Math.max(1, routePath.length - 1);
  const rawSamples = [];
  for (let i = 0; i <= totalSteps; i += 1) {
    const pt = routePath[Math.max(0, i - segLag)];
    rawSamples.push({
      t: (i / totalSteps) * ACTIVE_END_PCT,
      x: Number((gridX + pt.c * pitch).toFixed(1)),
      y: Number((gridY + pt.r * pitch).toFixed(1)),
    });
  }

  const kept = [rawSamples[0]];
  for (let i = 1; i < rawSamples.length - 1; i += 1) {
    const prev = kept[kept.length - 1];
    const cur = rawSamples[i];
    const next = rawSamples[i + 1];
    const dt1 = cur.t - prev.t;
    const dt2 = next.t - cur.t;
    if (dt1 > 0 && dt2 > 0) {
      const vx1 = (cur.x - prev.x) / dt1;
      const vy1 = (cur.y - prev.y) / dt1;
      const vx2 = (next.x - cur.x) / dt2;
      const vy2 = (next.y - cur.y) / dt2;
      if (Math.abs(vx1 - vx2) < 1e-4 && Math.abs(vy1 - vy2) < 1e-4) {
        continue;
      }
    }
    kept.push(cur);
  }
  if (rawSamples.length > 1) {
    kept.push(rawSamples[rawSamples.length - 1]);
  }

  const endPt = kept[kept.length - 1];
  const frames = kept.map((k) => `${fmtPct(k.t, pctDecimals)}%{transform:translate(${k.x}px,${k.y}px)}`);
  frames.push(`${FADE_END_PCT + 1}%{transform:translate(${endPt.x}px,${endPt.y}px)}`);
  frames.push(`97%,100%{transform:translate(${kept[0].x}px,${kept[0].y}px)}`);
  return `@keyframes ${animName}{${frames.join("")}}`;
}

function computeLoopDurationMs(totalSteps) {
  const activeMs = Math.max(1, totalSteps) * STEP_DURATION_MS;
  const rawLoopMs = activeMs / (ACTIVE_END_PCT / 100);
  const rounded = Math.round(rawLoopMs / 1000) * 1000;
  return Math.max(MIN_LOOP_MS, Math.min(MAX_LOOP_MS, rounded));
}

function buildSnakeElements(snakeColor, route, gridX, gridY, pitch, loopMs = LOOP_DURATION_MS, segmentSpecs = SNAKE_SEGMENTS, pctDecimals = 2) {
  const cssParts = [];
  const segRects = [];

  for (let segIdx = segmentSpecs.length - 1; segIdx >= 0; segIdx -= 1) {
    const spec = segmentSpecs[segIdx];
    const animName = `rss${segIdx}`;
    const cls = `rs-s${segIdx}`;
    const staticIdx = Math.min(segmentSpecs.length - 1 - segIdx, route.path.length - 1);
    const staticPt = route.path[Math.max(0, staticIdx)];
    const staticX = Number((gridX + staticPt.c * pitch).toFixed(1));
    const staticY = Number((gridY + staticPt.r * pitch).toFixed(1));

    cssParts.push(buildSegmentKeyframes(animName, route.path, segIdx, gridX, gridY, pitch, pctDecimals));
    cssParts.push(
      `.${cls}{transform:translate(${staticX}px,${staticY}px);animation:${animName} ${loopMs}ms linear infinite}`,
    );

    const offset = Number(((10 - spec.size) / 2).toFixed(2));
    segRects.push(
      `<g class="${cls}"><rect x="${offset}" y="${offset}" width="${spec.size}" height="${spec.size}" rx="${spec.rx}" fill="${snakeColor}" opacity="${spec.opacity}"/></g>`,
    );
  }

  return { css: cssParts.join(""), markup: segRects.join("\n      ") };
}

function buildStaticSnakeMarkup(snakeColor, cells) {
  const parts = [];
  for (let segIdx = SNAKE_SEGMENTS.length - 1; segIdx >= 0; segIdx -= 1) {
    const spec = SNAKE_SEGMENTS[segIdx];
    const pt = cells[Math.min(segIdx, cells.length - 1)];
    const offset = Number(((10 - spec.size) / 2).toFixed(2));
    parts.push(
      `<g transform="translate(${pt.x},${pt.y})"><rect x="${offset}" y="${offset}" width="${spec.size}" height="${spec.size}" rx="${spec.rx}" fill="${snakeColor}" opacity="${spec.opacity}"/></g>`,
    );
  }
  return parts.join("\n      ");
}

function assembleHudSvg({
  theme,
  bank,
  width,
  height,
  ariaLabel,
  styleBlock,
  cellRects,
  snakeMarkup,
  snakeClassAttr,
  progressClassAttr,
}) {
  const headingPath = bank.addText(
    "CONTRIBUTION_GRAPH",
    { font: "ibm-bold", x: 64, y: 36, fontSize: 14.5, letterSpacing: 1.2, anchor: "start" },
    { fill: "#EFE3CC" },
  );
  const handlePath = bank.addText(
    `@${USERNAME}`,
    { font: "space-regular", x: 716, y: 35, fontSize: 12.7, anchor: "end" },
    { fill: "#D4A62A" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel}">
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
    <filter id="rs-accent-glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="rs-snake-glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>
${styleBlock}
  <rect width="${width}" height="${height}" fill="#0F0D0C"/>
  <rect width="${width}" height="${height}" fill="url(#rs-aura)"/>

  <g fill="none" stroke="${theme.accent}" stroke-width="2" stroke-linecap="square" filter="url(#rs-accent-glow)">
    <path d="M 10 36 L 10 10 L 36 10"/>
    <path d="M 724 10 L 750 10 L 750 36"/>
    <path d="M 10 ${height - 36} L 10 ${height - 10} L 36 ${height - 10}"/>
    <path d="M 724 ${height - 10} L 750 ${height - 10} L 750 ${height - 36}"/>
  </g>

  <rect x="22" y="14" width="716" height="${height - 28}" rx="4" fill="url(#rs-glass)" stroke="${theme.border}" stroke-width="1"/>
  <line x1="36" y1="15" x2="724" y2="15" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>

  <path d="M 22 18 Q 22 14 26 14 L 734 14 Q 738 14 738 18 L 738 48 L 22 48 Z" fill="#181211" fill-opacity="0.92"/>
  <line x1="22" y1="48" x2="738" y2="48" stroke="${theme.border}" stroke-width="1"/>

  <g filter="url(#rs-gold-glow)">
    <path d="M 40 34 L 46 34 L 51 28 L 57 28" fill="none" stroke="#D4A62A" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="40" cy="34" r="2" fill="#D4A62A"/>
    <circle cx="57" cy="28" r="2.2" fill="none" stroke="#D4A62A" stroke-width="1.3"/>
  </g>
  ${headingPath}
  ${handlePath}

  <g id="rs-grid">
    ${cellRects.join("\n    ")}
  </g>

  <g${snakeClassAttr} id="rs-snake" filter="url(#rs-snake-glow)">
    ${snakeMarkup}
  </g>

  <rect x="44" y="165" width="672" height="6" rx="3" fill="#181110" stroke="${theme.border}" stroke-width="1"/>
  <rect${progressClassAttr} x="45" y="166" width="670" height="4" rx="2" fill="url(#rs-bar-grad)"/>
</svg>
`;
}

function renderSvg(weeks, explicitTheme) {
  const themeName = resolveActiveTheme(explicitTheme);
  const theme = themesConfig.themes[themeName];
  const bank = createGlyphBank("rsg");

  const width = 760;
  const height = 196;
  const numCols = weeks.length;
  const route = buildSingleSnakeRoute(weeks);

  const cellSize = 10;
  const pitch = 12.5;
  const gridW = (numCols - 1) * pitch + cellSize;
  const gridX = Number(((width - gridW) / 2).toFixed(1));
  const gridY = 64;
  const totalSteps = Math.max(1, route.path.length - 1);
  const loopMs = computeLoopDurationMs(totalSteps);

  const cellRects = [];
  const cellCss = [];
  let activeCellIdx = 0;

  for (let c = 0; c < numCols; c += 1) {
    for (let r = 0; r < 7; r += 1) {
      const cell = weeks[c][r];
      if (!cell) continue;
      const cx = Number((gridX + c * pitch).toFixed(1));
      const cy = Number((gridY + r * pitch).toFixed(1));
      if (cell.level <= 0) {
        cellRects.push(
          `<rect x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2" fill="${EMPTY_CELL_FILL}"/>`,
        );
        continue;
      }

      const key = `${c},${r}`;
      const fill = BRASS_LEVELS[cell.level];
      const stepIdx = route.eatenAtStep.get(key);

      if (stepIdx !== undefined) {
        const cls = `rc${activeCellIdx}`;
        activeCellIdx += 1;
        const eatPct = (stepIdx / totalSteps) * ACTIVE_END_PCT;
        const holdPct = fmtPct(Math.max(0.1, eatPct - 0.15));
        const gonePct = fmtPct(Math.min(FADE_START_PCT, eatPct + 0.65));
        cellCss.push(
          `@keyframes ${cls}{0%,${holdPct}%{fill:${fill}}${gonePct}%,96%{fill:${EMPTY_CELL_FILL}}98.5%,100%{fill:${fill}}}.${cls}{fill:${fill};animation:${cls} ${loopMs}ms linear infinite}`,
        );
        cellRects.push(
          `<rect class="rs-cell ${cls}" x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2"/>`,
        );
      } else {
        cellRects.push(
          `<rect x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2" fill="${fill}"/>`,
        );
      }
    }
  }

  const variants = [
    { specs: SNAKE_SEGMENTS, pctDecimals: 2 },
    { specs: [SNAKE_SEGMENTS[0], SNAKE_SEGMENTS[2], SNAKE_SEGMENTS[4]], pctDecimals: 1 },
    { specs: [SNAKE_SEGMENTS[0], SNAKE_SEGMENTS[3]], pctDecimals: 1 },
  ];

  for (const variant of variants) {
    const snake = buildSnakeElements(theme.accent, route, gridX, gridY, pitch, loopMs, variant.specs, variant.pctDecimals);

    const styleBlock = `
  <style>
    .rs-snake { animation: rsSnakeFade ${loopMs}ms linear infinite; }
    .rs-progress-fill { transform-box: fill-box; transform-origin: left center; transform: scaleX(0); animation: rsProgressFill ${loopMs}ms linear infinite; }
    @keyframes rsSnakeFade {
      0% { opacity: 0; }
      1.5%, ${FADE_START_PCT}% { opacity: 1; }
      ${FADE_END_PCT}%, 100% { opacity: 0; }
    }
    @keyframes rsProgressFill {
      0% { transform: scaleX(0); opacity: 1; }
      ${ACTIVE_END_PCT}%, ${FADE_START_PCT}% { transform: scaleX(1); opacity: 1; }
      ${FADE_END_PCT}%, 97% { transform: scaleX(1); opacity: 0; }
      98%, 100% { transform: scaleX(0); opacity: 0; }
    }
    ${cellCss.join("")}
    ${snake.css}
    @media (prefers-reduced-motion: reduce) {
      .rs-snake,
      .rs-progress-fill,
      .rs-cell,
      [class^="rs-s"] {
        animation: none !important;
      }
      .rs-snake { opacity: 1 !important; }
      .rs-progress-fill { transform: scaleX(1) !important; opacity: 1 !important; }
    }
  </style>
`;

    const svg = assembleHudSvg({
      theme,
      bank,
      width,
      height,
      ariaLabel: `CONTRIBUTION_GRAPH — @${USERNAME} (${route.eatenCount} contributions)`,
      styleBlock,
      cellRects,
      snakeMarkup: snake.markup,
      snakeClassAttr: ' class="rs-snake"',
      progressClassAttr: ' class="rs-progress-fill"',
    });

    if (Buffer.byteLength(svg, "utf8") <= MAX_SVG_BYTES) {
      return svg;
    }
  }

  throw new Error(`Generated github-snake-hud.svg exceeds ${MAX_SVG_BYTES} bytes even after compacting segments.`);
}

function renderFallbackSvg(explicitTheme) {
  const themeName = resolveActiveTheme(explicitTheme);
  const theme = themesConfig.themes[themeName];
  const bank = createGlyphBank("rsg");

  const width = 760;
  const height = 196;
  const numCols = 53;
  const cellSize = 10;
  const pitch = 12.5;
  const gridW = (numCols - 1) * pitch + cellSize;
  const gridX = Number(((width - gridW) / 2).toFixed(1));
  const gridY = 64;

  const cellRects = [];
  for (let c = 0; c < numCols; c += 1) {
    for (let r = 0; r < 7; r += 1) {
      const cx = Number((gridX + c * pitch).toFixed(1));
      const cy = Number((gridY + r * pitch).toFixed(1));
      cellRects.push(
        `<rect x="${cx}" y="${cy}" width="${cellSize}" height="${cellSize}" rx="2" fill="${EMPTY_CELL_FILL}"/>`,
      );
    }
  }

  const startCells = [4, 3, 2, 1, 0].map((c) => ({
    x: Number((gridX + c * pitch).toFixed(1)),
    y: Number(gridY.toFixed(1)),
  }));

  return assembleHudSvg({
    theme,
    bank,
    width,
    height,
    ariaLabel: `CONTRIBUTION_GRAPH — @${USERNAME}`,
    styleBlock: "",
    cellRects,
    snakeMarkup: buildStaticSnakeMarkup(theme.accent, startCells),
    snakeClassAttr: "",
    progressClassAttr: "",
  });
}

async function main() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  let svg;
  let usedFallback = false;

  if (!token) {
    console.warn("GITHUB_TOKEN (or GH_TOKEN) is not set; writing static single-snake fallback SVG.");
    svg = renderFallbackSvg();
    usedFallback = true;
  } else {
    try {
      const weeks = await fetchCalendarWeeks(USERNAME, token);
      svg = renderSvg(weeks);
    } catch (err) {
      console.warn(`GitHub GraphQL fetch failed (${err.message}); writing static single-snake fallback SVG.`);
      svg = renderFallbackSvg();
      usedFallback = true;
    }
  }

  if (/<text\b|<script\b|<foreignObject\b/i.test(svg)) {
    throw new Error("Disallowed <text>, <script>, or <foreignObject> detected in github-snake-hud.svg");
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, svg, "utf8");
  const loopMatch = svg.match(/rsSnakeFade\s+(\d+)ms/);
  console.log(
    `Generated ${OUTPUT_PATH} (${Buffer.byteLength(svg, "utf8")} bytes${usedFallback ? ", FALLBACK" : `, loop=${loopMatch ? loopMatch[1] : LOOP_DURATION_MS}ms`})`,
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  LOOP_DURATION_MS,
  BRASS_LEVELS,
  EMPTY_CELL_FILL,
  resolveActiveTheme,
  fetchCalendarWeeks,
  normalizeWeeks,
  buildEmptyWeeks,
  buildSingleSnakeRoute,
  renderSvg,
  renderFallbackSvg,
};
