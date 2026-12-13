#!/usr/bin/env node
/**
 * Custom dual-snake contribution graph generator for Chz07yon/Chz07yon.
 *
 * Fetches GitHub contribution calendar data via GraphQL, splits the grid at
 * the middle week (RED owns weeks 0..midCol moving right; CYAN owns
 * weeks midCol+1..W-1 moving left), renders brass #D4A62A intensity cells,
 * and emits a self-contained 760px HUD SVG with outlined typography.
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank, measureTextWidth } = require("./text-to-path");
const themesConfig = require("./themes.json");

const USERNAME = process.env.GITHUB_USERNAME || "Chz07yon";
const OUTPUT_PATH = process.argv[2] || "out/github-snake-hud.svg";
const GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

// Loop timing (24s inside the 20-30s requirement)
const LOOP_DURATION_MS = 24000;
const ACTIVE_END_PCT = 84;
const FADE_START_PCT = 89;
const FADE_END_PCT = 94;
const MAX_SVG_BYTES = 150 * 1024;
const SNAKE_SEGMENTS = [
  { size: 11, rx: 3, opacity: 1, isHead: true },
  { size: 9.4, rx: 2.5, opacity: 0.96, isHead: false },
  { size: 8.4, rx: 2.3, opacity: 0.88, isHead: false },
  { size: 7.4, rx: 2, opacity: 0.78, isHead: false },
  { size: 6.2, rx: 1.8, opacity: 0.66, isHead: false },
];

// Fixed division colours (never shift with daily theme)
const DIVISION_RED = "#C0392B";
const DIVISION_CYAN = "#2A7F9E";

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
      "User-Agent": "chz07yon-dual-snake-generator",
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
 * Splits grid columns into disjoint halves at midCol = Math.floor(W / 2).
 * Middle column belongs exclusively to RED so the two snakes never overlap.
 */
function splitGridRanges(numCols) {
  const midCol = Math.floor((numCols - 1) / 2);
  return {
    midCol,
    redRange: { colStart: 0, colEnd: midCol, stepDir: 1 },
    cyanRange: {
      colStart: numCols - 1,
      colEnd: Math.min(numCols - 1, midCol + 1),
      stepDir: -1,
    },
  };
}

function buildSnakeRoute(weeks, { colStart, colEnd, stepDir, startPos, endPos }) {
  const path = [{ c: startPos.c, r: startPos.r }];
  let curC = startPos.c;
  let curR = startPos.r;

  function stepHoriz(targetC) {
    while (curC !== targetC) {
      curC += curC < targetC ? 1 : -1;
      path.push({ c: curC, r: curR });
    }
  }

  function stepVert(targetR) {
    while (curR !== targetR) {
      curR += curR < targetR ? 1 : -1;
      path.push({ c: curC, r: curR });
    }
  }

  for (let c = colStart; stepDir > 0 ? c <= colEnd : c >= colEnd; c += stepDir) {
    const col = weeks[c] || [];
    const activeRows = [];
    for (let r = 0; r < 7; r += 1) {
      if (col[r] && col[r].level > 0) activeRows.push(r);
    }
    if (activeRows.length === 0) continue;

    const minR = activeRows[0];
    const maxR = activeRows[activeRows.length - 1];
    const enterR = Math.abs(curR - minR) <= Math.abs(curR - maxR) ? minR : maxR;
    const exitR = enterR === minR ? maxR : minR;

    stepHoriz(c);
    stepVert(enterR);
    stepVert(exitR);
  }

  // Meet in the middle column
  stepHoriz(endPos.c);
  stepVert(endPos.r);

  // Deduplicate any accidentally equal consecutive cells (should not happen) and verify orthogonality
  const cleanPath = [path[0]];
  for (let i = 1; i < path.length; i += 1) {
    const prev = cleanPath[cleanPath.length - 1];
    const pt = path[i];
    if (pt.c !== prev.c || pt.r !== prev.r) {
      cleanPath.push(pt);
    }
  }

  // Track first visit step index for every active contribution cell in this snake's half
  const eatenAtStep = new Map();
  const minCol = Math.min(colStart, colEnd);
  const maxCol = Math.max(colStart, colEnd);
  for (let stepIdx = 0; stepIdx < cleanPath.length; stepIdx += 1) {
    const { c, r } = cleanPath[stepIdx];
    if (c < minCol || c > maxCol) continue;
    const cell = weeks[c] && weeks[c][r];
    if (cell && cell.level > 0) {
      const key = `${c},${r}`;
      if (!eatenAtStep.has(key)) {
        eatenAtStep.set(key, stepIdx);
      }
    }
  }

  return {
    path: cleanPath,
    eatenAtStep,
    eatenCount: eatenAtStep.size,
  };
}

function buildDottedLedgerSpan(bank, { label, labelColor, value, x, endX, y, fontSize }) {
  const valueStr = String(value);
  const labelPath = bank.addText(
    label,
    { font: "space-bold", x, y, fontSize, anchor: "start" },
    { fill: labelColor },
  );
  const valuePath = bank.addText(
    valueStr,
    { font: "space-bold", x: endX, y, fontSize, anchor: "end" },
    { fill: "#EFE3CC" },
  );

  const labelW = measureTextWidth(label, { font: "space-bold", fontSize });
  const valueW = measureTextWidth(valueStr, { font: "space-bold", fontSize });
  const dotW = measureTextWidth(".", { font: "space-regular", fontSize });
  const pad = 8;
  const start = x + labelW + pad;
  const end = endX - valueW - pad;
  const avail = Math.max(0, end - start);
  const dotCount = Math.max(2, Math.floor(avail / dotW));
  const dotsW = dotCount * dotW;

  const dotsPath = bank.addText(
    ".".repeat(dotCount),
    { font: "space-regular", x: start + (avail - dotsW) / 2, y, fontSize, anchor: "start" },
    { fill: "#8A8A8A", "fill-opacity": "0.65" },
  );

  return `${labelPath}\n    ${dotsPath}\n    ${valuePath}`;
}

function fmtPct(p) {
  return Number(p.toFixed(2));
}

function buildSegmentKeyframes(animName, path, segLag, gridX, gridY, pitch) {
  const totalSteps = Math.max(1, path.length - 1);
  const rawSamples = [];
  for (let i = 0; i <= totalSteps; i += 1) {
    const pt = path[Math.max(0, i - segLag)];
    rawSamples.push({
      t: (i / totalSteps) * ACTIVE_END_PCT,
      x: Number((gridX + pt.c * pitch).toFixed(1)),
      y: Number((gridY + pt.r * pitch).toFixed(1)),
    });
  }

  // Compress intermediate collinear constant-velocity points to keep SVG compact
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
  const frames = kept.map((k) => `${fmtPct(k.t)}%{transform:translate(${k.x}px,${k.y}px)}`);
  // Hold at middle while fading out, then snap cleanly back to start while hidden
  frames.push(`${FADE_END_PCT + 1}%{transform:translate(${endPt.x}px,${endPt.y}px)}`);
  frames.push(`96%,100%{transform:translate(${kept[0].x}px,${kept[0].y}px)}`);
  return `@keyframes ${animName}{${frames.join("")}}`;
}

function buildSnakeElements(idPrefix, color, route, gridX, gridY, pitch) {
  const cssParts = [];
  const segRects = [];

  // Render tail-to-head so the head always draws on top of trailing body segments
  for (let segIdx = SNAKE_SEGMENTS.length - 1; segIdx >= 0; segIdx -= 1) {
    const spec = SNAKE_SEGMENTS[segIdx];
    const animName = `${idPrefix}s${segIdx}`;
    const cls = `${idPrefix}-s${segIdx}`;
    // Static position (used under prefers-reduced-motion: reduce) places full 5-segment snake near start
    const staticIdx = Math.min(SNAKE_SEGMENTS.length - 1 - segIdx, route.path.length - 1);
    const staticPt = route.path[Math.max(0, staticIdx)];
    const staticX = Number((gridX + staticPt.c * pitch).toFixed(1));
    const staticY = Number((gridY + staticPt.r * pitch).toFixed(1));

    cssParts.push(buildSegmentKeyframes(animName, route.path, segIdx, gridX, gridY, pitch));
    cssParts.push(
      `.${cls}{transform:translate(${staticX}px,${staticY}px);animation:${animName} ${LOOP_DURATION_MS}ms linear infinite}`,
    );

    const offset = Number(((10 - spec.size) / 2).toFixed(2));
    const headVisor = spec.isHead
      ? `<rect x="3.5" y="3.5" width="3" height="3" rx="0.9" fill="#EFE3CC"/>`
      : "";
    segRects.push(
      `<g class="${cls}"><rect x="${offset}" y="${offset}" width="${spec.size}" height="${spec.size}" rx="${spec.rx}" fill="${color}" opacity="${spec.opacity}"/>${headVisor}</g>`,
    );
  }

  return { css: cssParts.join(""), markup: segRects.join("\n      ") };
}

function buildStaticSnakeMarkup(color, cells) {
  const parts = [];
  for (let segIdx = SNAKE_SEGMENTS.length - 1; segIdx >= 0; segIdx -= 1) {
    const spec = SNAKE_SEGMENTS[segIdx];
    const pt = cells[Math.min(segIdx, cells.length - 1)];
    const offset = Number(((10 - spec.size) / 2).toFixed(2));
    const headVisor = spec.isHead
      ? `<rect x="3.5" y="3.5" width="3" height="3" rx="0.9" fill="#EFE3CC"/>`
      : "";
    parts.push(
      `<g transform="translate(${pt.x},${pt.y})"><rect x="${offset}" y="${offset}" width="${spec.size}" height="${spec.size}" rx="${spec.rx}" fill="${color}" opacity="${spec.opacity}"/>${headVisor}</g>`,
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
  redMarkup,
  cyanMarkup,
  redCount,
  cyanCount,
  snakesClassAttr,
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
  const redLedger = buildDottedLedgerSpan(bank, {
    label: "RED",
    labelColor: DIVISION_RED,
    value: redCount,
    x: 50,
    endX: 352,
    y: 178,
    fontSize: 12.5,
  });
  const cyanLedger = buildDottedLedgerSpan(bank, {
    label: "CYAN",
    labelColor: DIVISION_CYAN,
    value: cyanCount,
    x: 408,
    endX: 710,
    y: 178,
    fontSize: 12.5,
  });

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
    ${bank.renderDefs()}
  </defs>
${styleBlock}
  <rect width="${width}" height="${height}" fill="#0F0D0C"/>
  <rect width="${width}" height="${height}" fill="url(#rs-aura)"/>

  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#rs-gold-glow)">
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

  <g${snakesClassAttr}>
    <g id="rs-snake-red">
      ${redMarkup}
    </g>
    <g id="rs-snake-cyan">
      ${cyanMarkup}
    </g>
  </g>

  <g id="rs-scoreboard">
    ${redLedger}
    ${cyanLedger}
  </g>

  <rect x="44" y="191" width="672" height="6" rx="3" fill="#181110" stroke="${theme.border}" stroke-width="1"/>
  <rect${progressClassAttr} x="45" y="192" width="670" height="4" rx="2" fill="url(#rs-bar-grad)"/>
</svg>
`;
}

function renderSvg(weeks, explicitTheme) {
  const themeName = resolveActiveTheme(explicitTheme);
  const theme = themesConfig.themes[themeName];
  const bank = createGlyphBank("rsg");

  const width = 760;
  const height = 220;
  const numCols = weeks.length;

  const { midCol, redRange, cyanRange } = splitGridRanges(numCols);
  const redRoute = buildSnakeRoute(weeks, {
    ...redRange,
    startPos: { c: 0, r: 0 },
    endPos: { c: midCol, r: 3 },
  });
  const cyanRoute = buildSnakeRoute(weeks, {
    ...cyanRange,
    startPos: { c: numCols - 1, r: 6 },
    endPos: { c: Math.min(numCols - 1, midCol + 1), r: 3 },
  });

  const cellSize = 10;
  const pitch = 12.5;
  const gridW = (numCols - 1) * pitch + cellSize;
  const gridX = Number(((width - gridW) / 2).toFixed(1));
  const gridY = 66;

  const redTotalSteps = Math.max(1, redRoute.path.length - 1);
  const cyanTotalSteps = Math.max(1, cyanRoute.path.length - 1);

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
      const isRed = c <= midCol;
      const stepIdx = isRed ? redRoute.eatenAtStep.get(key) : cyanRoute.eatenAtStep.get(key);
      const totalSteps = isRed ? redTotalSteps : cyanTotalSteps;

      if (stepIdx !== undefined) {
        const cls = `rc${activeCellIdx}`;
        activeCellIdx += 1;
        const eatPct = (stepIdx / totalSteps) * ACTIVE_END_PCT;
        const holdPct = fmtPct(Math.max(0.1, eatPct - 0.15));
        const gonePct = fmtPct(Math.min(FADE_START_PCT, eatPct + 0.65));
        cellCss.push(
          `@keyframes ${cls}{0%,${holdPct}%{fill:${fill}}${gonePct}%,95%{fill:${EMPTY_CELL_FILL}}98%,100%{fill:${fill}}}.${cls}{fill:${fill};animation:${cls} ${LOOP_DURATION_MS}ms linear infinite}`,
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

  const redSnake = buildSnakeElements("rsr", DIVISION_RED, redRoute, gridX, gridY, pitch);
  const cyanSnake = buildSnakeElements("rsc", DIVISION_CYAN, cyanRoute, gridX, gridY, pitch);

  const styleBlock = `
  <style>
    .rs-snakes { animation: rsSnakesFade ${LOOP_DURATION_MS}ms linear infinite; }
    .rs-progress-fill { transform-box: fill-box; transform-origin: left center; transform: scaleX(0); animation: rsProgressFill ${LOOP_DURATION_MS}ms linear infinite; }
    @keyframes rsSnakesFade {
      0% { opacity: 0; }
      1.5%, ${FADE_START_PCT}% { opacity: 1; }
      ${FADE_END_PCT}%, 100% { opacity: 0; }
    }
    @keyframes rsProgressFill {
      0% { transform: scaleX(0); opacity: 1; }
      ${ACTIVE_END_PCT}%, ${FADE_START_PCT}% { transform: scaleX(1); opacity: 1; }
      ${FADE_END_PCT}%, 96% { transform: scaleX(1); opacity: 0; }
      97%, 100% { transform: scaleX(0); opacity: 0; }
    }
    ${cellCss.join("")}
    ${redSnake.css}
    ${cyanSnake.css}
    @media (prefers-reduced-motion: reduce) {
      .rs-snakes,
      .rs-progress-fill,
      .rs-cell,
      [class^="rsr-s"],
      [class^="rsc-s"] {
        animation: none !important;
      }
      .rs-snakes { opacity: 1 !important; }
      .rs-progress-fill { transform: scaleX(1) !important; opacity: 1 !important; }
    }
  </style>
`;

  const svg = assembleHudSvg({
    theme,
    bank,
    width,
    height,
    ariaLabel: `CONTRIBUTION_GRAPH — RED ${redRoute.eatenCount}, CYAN ${cyanRoute.eatenCount}`,
    styleBlock,
    cellRects,
    redMarkup: redSnake.markup,
    cyanMarkup: cyanSnake.markup,
    redCount: redRoute.eatenCount,
    cyanCount: cyanRoute.eatenCount,
    snakesClassAttr: ' class="rs-snakes"',
    progressClassAttr: ' class="rs-progress-fill"',
  });

  const bytes = Buffer.byteLength(svg, "utf8");
  if (bytes > MAX_SVG_BYTES) {
    throw new Error(`Generated github-snake-hud.svg exceeds ${MAX_SVG_BYTES} bytes (${bytes} bytes).`);
  }
  return svg;
}

function renderFallbackSvg(explicitTheme) {
  const themeName = resolveActiveTheme(explicitTheme);
  const theme = themesConfig.themes[themeName];
  const bank = createGlyphBank("rsg");

  const width = 760;
  const height = 220;
  const numCols = 53;
  const cellSize = 10;
  const pitch = 12.5;
  const gridW = (numCols - 1) * pitch + cellSize;
  const gridX = Number(((width - gridW) / 2).toFixed(1));
  const gridY = 66;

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

  // Static start positions: RED at top-left moving right, CYAN at bottom-right moving left
  const redStartCells = [4, 3, 2, 1, 0].map((c) => ({
    x: Number((gridX + c * pitch).toFixed(1)),
    y: Number(gridY.toFixed(1)),
  }));
  const cyanStartCells = [48, 49, 50, 51, 52].map((c) => ({
    x: Number((gridX + c * pitch).toFixed(1)),
    y: Number((gridY + 6 * pitch).toFixed(1)),
  }));

  return assembleHudSvg({
    theme,
    bank,
    width,
    height,
    ariaLabel: "CONTRIBUTION_GRAPH — RED 0, CYAN 0",
    styleBlock: "",
    cellRects,
    redMarkup: buildStaticSnakeMarkup(DIVISION_RED, redStartCells),
    cyanMarkup: buildStaticSnakeMarkup(DIVISION_CYAN, cyanStartCells),
    redCount: 0,
    cyanCount: 0,
    snakesClassAttr: "",
    progressClassAttr: "",
  });
}

async function main() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  let svg;
  let usedFallback = false;

  if (!token) {
    console.warn("GITHUB_TOKEN (or GH_TOKEN) is not set; writing static dual-snake fallback SVG.");
    svg = renderFallbackSvg();
    usedFallback = true;
  } else {
    try {
      const weeks = await fetchCalendarWeeks(USERNAME, token);
      svg = renderSvg(weeks);
    } catch (err) {
      console.warn(`GitHub GraphQL fetch failed (${err.message}); writing static dual-snake fallback SVG.`);
      svg = renderFallbackSvg();
      usedFallback = true;
    }
  }

  if (/<text\b|<script\b|<foreignObject\b/i.test(svg)) {
    throw new Error("Disallowed <text>, <script>, or <foreignObject> detected in github-snake-hud.svg");
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, svg, "utf8");
  console.log(
    `Generated ${OUTPUT_PATH} (${Buffer.byteLength(svg, "utf8")} bytes${usedFallback ? ", FALLBACK" : `, loop=${LOOP_DURATION_MS}ms`})`,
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
  DIVISION_RED,
  DIVISION_CYAN,
  BRASS_LEVELS,
  EMPTY_CELL_FILL,
  resolveActiveTheme,
  fetchCalendarWeeks,
  normalizeWeeks,
  buildEmptyWeeks,
  splitGridRanges,
  buildSnakeRoute,
  renderSvg,
  renderFallbackSvg,
};
