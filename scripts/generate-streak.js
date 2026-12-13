#!/usr/bin/env node
/**
 * Fetches contribution calendar data for Chz07yon via the GitHub GraphQL API
 * (using IST / Asia/Kolkata dates) and writes streak-hud.svg.
 *
 * Design rules:
 * - Slim strip matching stats-hud.svg width, #0F0D0C self-contained background
 * - Left: odometer-style cream digit boxes on ink #0F0D0C with 1px theme accent border + brass DAY STREAK label
 * - Right: LONGEST STREAK and THIS YEAR ledger rows with dotted leaders
 * - Bottom edge: 7 squares for the last 7 days (filled = theme accent, unfilled = outline only)
 * - No glow, no gradients, no flame icons, no emoji, zero <text> elements
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank, measureTextWidth, loadFont } = require("./text-to-path");
const themesConfig = require("./themes.json");

const USERNAME = process.env.GITHUB_USERNAME || "Chz07yon";
const OUTPUT_PATH = process.argv[2] || "out/streak-hud.svg";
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

function getCapBaselineOffset(fontKey, fontSize) {
  const f = loadFont(fontKey);
  const glyph = f.charToGlyph("0");
  const bbox = glyph.getBoundingBox();
  const scale = fontSize / f.unitsPerEm;
  return ((bbox.y1 + bbox.y2) / 2) * scale;
}

function buildDottedLeaderRow(bank, { label, value, x, endX, y, fontSize, labelColor, dotColor, valueColor }) {
  const valueStr = String(value);
  const labelPath = bank.addText(
    label,
    { font: "space-bold", x, y, fontSize, anchor: "start" },
    { fill: labelColor },
  );
  const valuePath = bank.addText(
    valueStr,
    { font: "space-bold", x: endX, y, fontSize, anchor: "end" },
    { fill: valueColor },
  );

  const labelW = measureTextWidth(label, { font: "space-bold", fontSize });
  const valueW = measureTextWidth(valueStr, { font: "space-bold", fontSize });
  const dotAdvance = measureTextWidth(".", { font: "space-regular", fontSize });

  const gapPad = Math.max(10, Math.round(fontSize * 0.45));
  const dotsStart = x + labelW + gapPad;
  const dotsEnd = endX - valueW - gapPad;
  const availableW = Math.max(0, dotsEnd - dotsStart);
  const dotCount = Math.max(2, Math.floor(availableW / dotAdvance));
  const dotsText = ".".repeat(dotCount);
  const dotsWidth = dotCount * dotAdvance;
  const dotsCenterX = dotsStart + availableW / 2;

  const dotsPath = bank.addText(
    dotsText,
    { font: "space-regular", x: dotsCenterX - dotsWidth / 2, y, fontSize, anchor: "start" },
    { fill: dotColor, "fill-opacity": "0.65" },
  );

  return `${labelPath}\n    ${dotsPath}\n    ${valuePath}`;
}

function renderSvg(metrics, explicitTheme) {
  const themeName = resolveActiveTheme(explicitTheme);
  const theme = themesConfig.themes[themeName];
  const bank = createGlyphBank("st");

  const width = 760;
  const height = 124;

  // Left zone: odometer digit boxes (x: 22..246, center: 134)
  const leftCenterX = 134;
  const maxBoxStripW = 198;
  const digits = String(Math.max(0, metrics.currentStreak)).split("");
  const nDigits = digits.length;

  let boxW = 36;
  let boxGap = 8;
  let digitFontSize = 26;
  if (nDigits === 4) {
    boxW = 34;
    boxGap = 6;
    digitFontSize = 24;
  } else if (nDigits >= 5) {
    boxGap = 5;
    boxW = Math.max(22, Math.floor((maxBoxStripW - boxGap * (nDigits - 1)) / nDigits));
    digitFontSize = Math.max(15, Math.round(boxW * 0.72));
  }

  const boxH = 40;
  const boxY = 18;
  const stripW = nDigits * boxW + (nDigits - 1) * boxGap;
  const stripStartX = leftCenterX - stripW / 2;
  const digitBaselineY = boxY + boxH / 2 + getCapBaselineOffset("ibm-bold", digitFontSize);

  const boxesSvg = digits
    .map((ch, idx) => {
      const bx = Number((stripStartX + idx * (boxW + boxGap)).toFixed(1));
      const digitPath = bank.addText(
        ch,
        { font: "ibm-bold", x: bx + boxW / 2, y: digitBaselineY, fontSize: digitFontSize, anchor: "middle" },
        { fill: "#EFE3CC" },
      );
      return `<rect x="${bx}" y="${boxY}" width="${boxW}" height="${boxH}" rx="3" fill="#0F0D0C" stroke="${theme.accent}" stroke-width="1"/>\n    ${digitPath}`;
    })
    .join("\n    ");

  const dayStreakLabel = bank.addText(
    "CURRENT STREAK",
    { font: "space-bold", x: leftCenterX, y: 76, fontSize: 11, letterSpacing: 1.0, anchor: "middle" },
    { fill: "#D4A62A" },
  );

  // Right zone: two ledger rows with dotted leaders (x: 274..714)
  const rowFontSize = 12.5;
  const longestRow = buildDottedLeaderRow(bank, {
    label: "LONGEST STREAK",
    value: metrics.longestStreak,
    x: 274,
    endX: 714,
    y: 39,
    fontSize: rowFontSize,
    labelColor: "#D4A62A",
    dotColor: "#8A8A8A",
    valueColor: "#EFE3CC",
  });
  const yearRow = buildDottedLeaderRow(bank, {
    label: "CONTRIBUTIONS THIS YEAR",
    value: metrics.contributionsThisYear,
    x: 274,
    endX: 714,
    y: 68,
    fontSize: rowFontSize,
    labelColor: "#D4A62A",
    dotColor: "#8A8A8A",
    valueColor: "#EFE3CC",
  });

  // Bottom edge: 7 small squares for the last 7 days
  const sqSize = 12;
  const sqGap = 10;
  const sqTotalW = 7 * sqSize + 6 * sqGap;
  const sqStartX = (width - sqTotalW) / 2;
  const sqY = 95;
  const daysSvg = metrics.last7Days
    .map((active, i) => {
      const sx = sqStartX + i * (sqSize + sqGap);
      const fill = active ? theme.accent : "none";
      return `<rect x="${sx}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="2" fill="${fill}" stroke="${theme.accent}" stroke-width="1"/>`;
    })
    .join("\n    ");

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub streak: current streak ${metrics.currentStreak}, longest ${metrics.longestStreak}, contributions this year ${metrics.contributionsThisYear}">
  <defs>
    ${bank.renderDefs()}
  </defs>

  <!-- Self-contained solid Ink background -->
  <rect width="${width}" height="${height}" fill="#0F0D0C"/>

  <!-- Brass HUD corner brackets (no glow) -->
  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square">
    <path d="M 10 30 L 10 7 L 32 7"/>
    <path d="M 728 7 L 750 7 L 750 30"/>
    <path d="M 10 94 L 10 117 L 32 117"/>
    <path d="M 728 117 L 750 117 L 750 94"/>
  </g>

  <!-- Flat panel container (no gradients, no glow) -->
  <rect x="22" y="10" width="716" height="104" rx="4" fill="#120F0E" stroke="${theme.border}" stroke-width="1"/>

  <!-- Vertical divider between odometer and ledger -->
  <line x1="248" y1="18" x2="248" y2="82" stroke="${theme.border}" stroke-width="1"/>

  <!-- Left: Odometer current streak -->
  <g>
    ${boxesSvg}
    ${dayStreakLabel}
  </g>

  <!-- Right: Ledger rows -->
  <g>
    ${longestRow}
    ${yearRow}
  </g>

  <!-- Bottom separator + 7-day activity squares -->
  <line x1="40" y1="88" x2="720" y2="88" stroke="${theme.border}" stroke-width="1"/>
  <g>
    ${daysSvg}
  </g>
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

  const svg = renderSvg(metrics);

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
