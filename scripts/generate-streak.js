#!/usr/bin/env node
/**
 * Fetches contribution calendar data for Chz07yon via the GitHub GraphQL API
 * (using IST / Asia/Kolkata dates) and writes a minimal 760px streak strip (streak-hud.svg).
 *
 * Design rules:
 * - #0F0D0C self-contained background, zero boxes, zero brackets, zero glow, zero gradients, zero <text>
 * - Dot-matrix 5x7 numerals for current streak (100% accent), longest streak & contributions this year (cream)
 * - 7 small LED squares for the last 7 days labelled by IST weekday initial (oldest to newest):
 *   filled 100% when contributed, outlined 30% when not, and today outlined in cream #EFE3CC
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank } = require("./text-to-path");
const { renderDotMatrix, buildTextBitmap } = require("./dot-matrix");
const { createRng, buildCycleCss } = require("./anim-cycle");
const themesConfig = require("./themes.json");

const USERNAME = process.env.GITHUB_USERNAME || "Chz07yon";
const POSITIONAL_ARGS = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const OUTPUT_PATH = POSITIONAL_ARGS[0] || "out/streak-hud.svg";
const DEFAULT_LIGHT = process.argv.includes("--light") || (process.env.THEME_MODE || "").toLowerCase() === "light";
const GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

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

function resolvePalette(explicitTheme, explicitMode) {
  const themeName = resolveActiveTheme(explicitTheme);
  const themeObj = themesConfig.themes[themeName];
  const isLight = explicitMode ? explicitMode.toLowerCase() === "light" : DEFAULT_LIGHT;
  return isLight ? themeObj.light : themeObj;
}

function getIstTodayString(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

const YEARS_QUERY = `
query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionYears
    }
  }
}
`;

const CALENDAR_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
  }
}
`;

async function graphql(query, variables, token) {
  const res = await fetch(GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "chz07yon-streak-generator",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

async function fetchContributionDays(login, token, todayIst) {
  const istYear = Number(todayIst.slice(0, 4));
  const yearsData = await graphql(YEARS_QUERY, { login }, token);
  const user = yearsData && yearsData.user;
  if (!user) {
    throw new Error(`GitHub user "${login}" not found.`);
  }

  const rawYears = (user.contributionsCollection && user.contributionsCollection.contributionYears) || [];
  const yearSet = new Set(rawYears);
  yearSet.add(istYear);
  const years = Array.from(yearSet).sort((a, b) => a - b);

  const dayMap = new Map();
  for (const year of years) {
    const from = `${year}-01-01T00:00:00+05:30`;
    const to = `${year}-12-31T23:59:59+05:30`;
    const calData = await graphql(CALENDAR_QUERY, { login, from, to }, token);
    const weeks =
      (calData &&
        calData.user &&
        calData.user.contributionsCollection &&
        calData.user.contributionsCollection.contributionCalendar &&
        calData.user.contributionsCollection.contributionCalendar.weeks) ||
      [];

    for (const week of weeks) {
      for (const day of week.contributionDays || []) {
        if (day.date <= todayIst) {
          const prev = dayMap.get(day.date) || 0;
          dayMap.set(day.date, Math.max(prev, day.contributionCount || 0));
        }
      }
    }
  }

  return dayMap;
}

function computeStreakMetrics(dayMap, todayIst) {
  const istYearPrefix = `${todayIst.slice(0, 4)}-`;
  let contributionsThisYear = 0;

  for (const [date, count] of dayMap.entries()) {
    if (date <= todayIst && date.startsWith(istYearPrefix)) {
      contributionsThisYear += count;
    }
  }

  const dates = Array.from(dayMap.keys())
    .filter((d) => d <= todayIst)
    .sort();

  let longestStreak = 0;
  if (dates.length > 0) {
    let run = 0;
    let cursor = dates[0];
    while (cursor <= todayIst) {
      if ((dayMap.get(cursor) || 0) > 0) {
        run += 1;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
      cursor = addDays(cursor, 1);
    }
  }

  const yesterdayIst = addDays(todayIst, -1);
  let anchor = null;
  if ((dayMap.get(todayIst) || 0) > 0) {
    anchor = todayIst;
  } else if ((dayMap.get(yesterdayIst) || 0) > 0) {
    anchor = yesterdayIst;
  }

  let currentStreak = 0;
  while (anchor && (dayMap.get(anchor) || 0) > 0) {
    currentStreak += 1;
    anchor = addDays(anchor, -1);
  }

  const last7Days = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const d = addDays(todayIst, offset);
    last7Days.push((dayMap.get(d) || 0) > 0);
  }

  return {
    currentStreak,
    longestStreak,
    contributionsThisYear,
    last7Days,
  };
}

function getWeekdayInitialIst(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return ["S", "M", "T", "W", "T", "F", "S"][utcDay];
}

function renderCenteredDotNumeral({ valueStr, centerX, baseY, onFill, offFill, unitId, patternId, wrapCellFn = null }) {
  const digits = valueStr.length;
  let cellSize = 4.3;
  let pitch = 5.5;
  let rx = 1.0;
  if (digits === 4) {
    cellSize = 3.5;
    pitch = 4.5;
    rx = 0.8;
  } else if (digits >= 5) {
    cellSize = 2.8;
    pitch = 3.6;
    rx = 0.65;
  }

  const padCols = 1;
  const padRows = 1;
  const { cols, rows } = buildTextBitmap(valueStr, 1);
  const totalCols = cols + padCols * 2;
  const totalRows = rows + padRows * 2;
  const totalW = (totalCols - 1) * pitch + cellSize;
  const totalH = (totalRows - 1) * pitch + cellSize;
  const x = Number((centerX - totalW / 2).toFixed(1));
  const y = Number((baseY - totalH / 2).toFixed(1));

  return renderDotMatrix({
    text: valueStr,
    x,
    y,
    cellSize,
    pitch,
    rx,
    onFill,
    offFill,
    gapCols: 1,
    padCols,
    padRows,
    patternId,
    unitId,
    wrapCellFn,
  });
}

function renderSvg(metrics, explicitTheme, todayIst = getIstTodayString(), explicitMode) {
  const theme = resolvePalette(explicitTheme, explicitMode);
  const bank = createGlyphBank("st");
  const rngBuild = createRng("streak-hud-b");
  const rngClear = createRng("streak-hud-c");
  const wrapCell = (bi, content) => {
    const ci = Math.floor(rngClear() * 16);
    return `<g class="skb${bi}"><g class="skc${ci}">${content}</g></g>`;
  };
  const scatterCell = (el) => wrapCell(Math.floor(rngBuild() * 15), el);

  const width = 760;
  const height = 98;
  const metricBaseY = 37;
  const labelY = 81;

  const dmCurrent = renderCenteredDotNumeral({
    valueStr: String(Math.max(0, metrics.currentStreak || 0)),
    centerX: 96,
    baseY: metricBaseY,
    onFill: theme.r100,
    offFill: theme.r12,
    unitId: "stk-c1",
    patternId: "stk-p1",
    wrapCellFn: scatterCell,
  });
  const dmLongest = renderCenteredDotNumeral({
    valueStr: String(Math.max(0, metrics.longestStreak || 0)),
    centerX: 276,
    baseY: metricBaseY,
    onFill: theme.fg,
    offFill: theme.r12,
    unitId: "stk-c2",
    patternId: "stk-p2",
    wrapCellFn: scatterCell,
  });
  const dmYear = renderCenteredDotNumeral({
    valueStr: String(Math.max(0, metrics.contributionsThisYear || 0)),
    centerX: 458,
    baseY: metricBaseY,
    onFill: theme.fg,
    offFill: theme.r12,
    unitId: "stk-c3",
    patternId: "stk-p3",
    wrapCellFn: scatterCell,
  });

  const lblCurrent = wrapCell(
    3,
    bank.addText(
      "CURRENT STREAK",
      { font: "space-regular", x: 96, y: labelY, fontSize: 10, letterSpacing: 0.4, anchor: "middle" },
      { fill: theme.fg },
    ),
  );
  const lblLongest = wrapCell(
    6,
    bank.addText(
      "LONGEST STREAK",
      { font: "space-regular", x: 276, y: labelY, fontSize: 10, letterSpacing: 0.4, anchor: "middle" },
      { fill: theme.fg },
    ),
  );
  const lblYear = wrapCell(
    9,
    bank.addText(
      "THIS YEAR",
      { font: "space-regular", x: 458, y: labelY, fontSize: 10, letterSpacing: 0.4, anchor: "middle" },
      { fill: theme.fg },
    ),
  );
  const lblLast7 = wrapCell(
    12,
    bank.addText(
      "LAST 7 DAYS",
      { font: "space-regular", x: 655, y: labelY, fontSize: 10, letterSpacing: 0.4, anchor: "middle" },
      { fill: theme.fg },
    ),
  );

  const sqSize = 15;
  const sqGap = 9;
  const sqTotalW = 7 * sqSize + 6 * sqGap;
  const sqStartX = 655 - sqTotalW / 2;
  const sqY = 24;

  const daysSvg = Array.from({ length: 7 }, (_, i) => {
    const active = Boolean(metrics.last7Days && metrics.last7Days[i]);
    const isToday = i === 6;
    const dateStr = addDays(todayIst, i - 6);
    const dayLetter = getWeekdayInitialIst(dateStr);
    const sx = Number((sqStartX + i * (sqSize + sqGap)).toFixed(1));

    const fill = active ? theme.r100 : "none";
    const strokeAttr = isToday
      ? ` stroke="${theme.fg}" stroke-width="1.5"`
      : active
        ? ""
        : ` stroke="${theme.r30}" stroke-width="1.1"`;

    const dayLabel = bank.addText(
      dayLetter,
      {
        font: isToday ? "space-bold" : "space-regular",
        x: sx + sqSize / 2,
        y: sqY + sqSize + 15,
        fontSize: 10,
        anchor: "middle",
      },
      { fill: isToday ? theme.fg : theme.r80 },
    );

    const bi = Math.min(19, 6 + i * 2);
    return wrapCell(
      bi,
      `<rect x="${sx}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${fill}"${strokeAttr}/>\n    ${dayLabel}`,
    );
  }).join("\n    ");

  const css = buildCycleCss({
    prefix: "sk",
    cycleMs: 10800,
    buildBuckets: 20,
    clearBuckets: 16,
    buildStartMs: 150,
    buildEndMs: 1950,
    clearStartMs: 8800,
    clearEndMs: 10250,
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub streak: current streak ${metrics.currentStreak}, longest ${metrics.longestStreak}, contributions this year ${metrics.contributionsThisYear}">
  <defs>
    ${dmCurrent.defs}
    ${dmLongest.defs}
    ${dmYear.defs}
    ${bank.renderDefs()}
  </defs>
  ${css}
  <rect width="${width}" height="${height}" fill="${theme.bg}"/>
  ${dmCurrent.markup}
  ${lblCurrent}
  ${wrapCell(1, `<line x1="186" y1="16" x2="186" y2="84" stroke="${theme.r30}" stroke-width="1"/>`)}
  ${dmLongest.markup}
  ${lblLongest}
  ${wrapCell(4, `<line x1="366" y1="16" x2="366" y2="84" stroke="${theme.r30}" stroke-width="1"/>`)}
  ${dmYear.markup}
  ${lblYear}
  ${wrapCell(8, `<line x1="550" y1="16" x2="550" y2="84" stroke="${theme.r30}" stroke-width="1"/>`)}
  ${daysSvg}
  ${lblLast7}
</svg>
`;
}

const FALLBACK_METRICS = {
  currentStreak: 0,
  longestStreak: 0,
  contributionsThisYear: 0,
  last7Days: [false, false, false, false, false, false, false],
};

async function main() {
  const todayIst = getIstTodayString();
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  let metrics = FALLBACK_METRICS;
  let usedFallback = false;

  if (!token) {
    console.warn("GITHUB_TOKEN (or GH_TOKEN) is not set; writing fallback 0-streak SVG.");
    usedFallback = true;
  } else {
    try {
      const dayMap = await fetchContributionDays(USERNAME, token, todayIst);
      metrics = computeStreakMetrics(dayMap, todayIst);
    } catch (err) {
      console.warn(`GitHub API fetch failed (${err.message}); writing fallback 0-streak SVG.`);
      usedFallback = true;
    }
  }

  const svg = renderSvg(metrics, undefined, todayIst);

  if (/<text\b|<script\b|<foreignObject\b|<linearGradient\b|<radialGradient\b|<filter\b/i.test(svg)) {
    throw new Error("Disallowed tag (<text>, <script>, <foreignObject>, gradient, or filter) detected in streak-hud.svg");
  }

  const outDir = path.dirname(OUTPUT_PATH);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, svg, "utf8");

  console.log(
    `Generated ${OUTPUT_PATH} (${Buffer.byteLength(svg, "utf8")} bytes${usedFallback ? ", FALLBACK" : ""}) — IST=${todayIst}, streak=${metrics.currentStreak}, longest=${metrics.longestStreak}, year=${metrics.contributionsThisYear}, last7=${metrics.last7Days.map((b) => (b ? "1" : "0")).join("")}`,
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  FALLBACK_METRICS,
  getIstTodayString,
  addDays,
  computeStreakMetrics,
  renderSvg,
};
