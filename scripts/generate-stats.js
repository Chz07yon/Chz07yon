#!/usr/bin/env node
/**
 * Fetches GitHub statistics and top 5 languages for Chz07yon via the
 * GitHub GraphQL API and writes a static 760x224 two-column SVG (stats-hud.svg).
 * Left column: stacked LED-block bars for stats.
 * Right column: 10x10 waffle grid + legend for top 5 languages.
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank } = require("./text-to-path");
const { buildCycleCss } = require("./anim-cycle");
const { renderDividerMarkup, renderSectionHeading } = require("./section-chrome");
const themesConfig = require("./themes.json");

const USERNAME = process.env.GITHUB_USERNAME || "Chz07yon";
const POSITIONAL_ARGS = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const OUTPUT_PATH = POSITIONAL_ARGS[0] || "out/stats-hud.svg";
const DEFAULT_LIGHT = process.argv.includes("--light") || (process.env.THEME_MODE || "").toLowerCase() === "light";
// Matches entries listed in hackathons.svg (4) and projects.svg (4)
const HACKATHONS_ENTERED = 4;
const LIVE_PROJECTS = 4;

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

const GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

const STATS_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!, $after: String) {
  user(login: $login) {
    allPublicRepos: repositories(privacy: PUBLIC, ownerAffiliations: OWNER) {
      totalCount
    }
    repositories(first: 100, privacy: PUBLIC, ownerAffiliations: OWNER, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        isFork
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
            }
          }
        }
      }
    }
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      restrictedContributionsCount
    }
    pullRequests {
      totalCount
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
      "User-Agent": "chz07yon-stats-generator",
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

async function fetchUserStats(login, token) {
  const now = new Date();
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0));
  const from = yearStart.toISOString();
  const to = now.toISOString();

  let after = null;
  let hasNextPage = true;

  let publicRepos = 0;
  let commitsThisYear = 0;
  let pullRequests = 0;
  const languageBytes = new Map();

  while (hasNextPage) {
    const data = await graphql(STATS_QUERY, { login, from, to, after }, token);
    const user = data && data.user;
    if (!user) {
      throw new Error(`GitHub user "${login}" not found.`);
    }

    if (after === null) {
      publicRepos = user.allPublicRepos.totalCount;
      commitsThisYear =
        (user.contributionsCollection.totalCommitContributions || 0) +
        (user.contributionsCollection.restrictedContributionsCount || 0);
      pullRequests = user.pullRequests.totalCount;
    }

    for (const repo of user.repositories.nodes) {
      if (!repo.isFork && repo.languages && repo.languages.edges) {
        for (const edge of repo.languages.edges) {
          const name = edge.node && edge.node.name;
          const size = edge.size || 0;
          if (name && size > 0) {
            languageBytes.set(name, (languageBytes.get(name) || 0) + size);
          }
        }
      }
    }

    hasNextPage = user.repositories.pageInfo.hasNextPage;
    after = user.repositories.pageInfo.endCursor;
  }

  const totalBytes = Array.from(languageBytes.values()).reduce((a, b) => a + b, 0);
  const topLanguages = Array.from(languageBytes.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, bytes]) => ({
      name,
      bytes,
      pct: totalBytes > 0 ? (bytes / totalBytes) * 100 : 0,
    }));

  return {
    publicRepos,
    hackathonsEntered: HACKATHONS_ENTERED,
    commitsThisYear,
    pullRequests,
    liveProjects: LIVE_PROJECTS,
    topLanguages,
  };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncateLabel(str, maxLen) {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + "\u2026";
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function computeScaleMax(values) {
  const sorted = [...values].map((v) => Math.max(0, Number(v) || 0)).sort((a, b) => b - a);
  const largest = sorted[0] || 0;
  const second = sorted[1] || 0;
  // Cap outliers when the largest exceeds 2.5x the second-largest so small metrics remain legible
  if (largest > Math.max(14, second * 2.5)) {
    return Math.max(14, Math.ceil(second * 1.5));
  }
  return Math.max(14, largest);
}

function allocateWaffleCounts(languages) {
  if (!languages || languages.length === 0) return [];
  const weights = languages.map((l) => Math.max(0, Number(l.pct) || 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return languages.map(() => 0);

  const exact = weights.map((w) => (w / sum) * 100);
  const counts = exact.map((e) => Math.floor(e));
  let remainder = 100 - counts.reduce((a, b) => a + b, 0);

  const order = exact
    .map((e, i) => ({ i, frac: e - counts[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < remainder; k += 1) {
    counts[order[k % order.length].i] += 1;
  }
  return counts;
}

function renderSvg(stats, explicitTheme, explicitMode) {
  const theme = resolvePalette(explicitTheme, explicitMode);
  const bank = createGlyphBank("sg");
  const wrapCell = (bi, content) => `<g class="sgb sgb${bi}">${content}</g>`;

  const width = 760;
  const height = 224;

  // Sub-labels for the two columns
  const statsHeading = bank.addText(
    "stats",
    { font: "space-bold", x: 26, y: 24, fontSize: 11, letterSpacing: 0.8, anchor: "start" },
    { fill: theme.r55 },
  );
  const langsHeading = bank.addText(
    "languages",
    { font: "space-bold", x: 422, y: 24, fontSize: 11, letterSpacing: 0.8, anchor: "start" },
    { fill: theme.r55 },
  );

  // Left column: 5 stacked LED-block bars (blocks 6px, 2px gap -> 8px pitch)
  const metrics = [
    { label: "COMMITS", value: Number(stats.commitsThisYear) || 0 },
    { label: "PRs", value: Number(stats.pullRequests) || 0 },
    { label: "REPOS", value: Number(stats.publicRepos) || 0 },
    { label: "HACKS", value: Number(stats.hackathonsEntered ?? HACKATHONS_ENTERED) || 0 },
    { label: "LIVE", value: Number(stats.liveProjects ?? LIVE_PROJECTS) || 0 },
  ];

  const maxRows = 14;
  const blockSize = 6;
  const blockGap = 2;
  const pitch = blockSize + blockGap; // 8px
  const colsPerBar = 3; // 3x6 + 2x2 = 22px bar width
  const barBottomY = 186;
  const scaleMax = computeScaleMax(metrics.map((m) => m.value));

  const leftAreaX = 16;
  const leftAreaW = 360;
  const slotW = leftAreaW / metrics.length; // 72px

  const barsSvg = metrics
    .map((m, idx) => {
      const cx = Number((leftAreaX + slotW * (idx + 0.5)).toFixed(1));
      const barLeft = Number((cx - (colsPerBar * pitch - blockGap) / 2).toFixed(1));
      const rowsFilled =
        m.value <= 0
          ? 0
          : Math.min(maxRows, Math.max(1, Math.round((Math.min(m.value, scaleMax) / scaleMax) * maxRows)));

      const blocks = [];
      for (let r = 0; r < rowsFilled; r += 1) {
        const y = barBottomY - (r + 1) * blockSize - r * blockGap;
        const ratio = rowsFilled <= 1 ? 1 : r / (rowsFilled - 1);
        let fill = theme.r55;
        if (ratio >= 0.68) fill = theme.r100;
        else if (ratio >= 0.34) fill = theme.r80;

        for (let c = 0; c < colsPerBar; c += 1) {
          const x = Number((barLeft + c * pitch).toFixed(1));
          const colStart = idx * 2;
          const rowSpan = rowsFilled <= 1 ? 0 : Math.round((r / (rowsFilled - 1)) * 12);
          const bi = Math.min(22, colStart + rowSpan);
          blocks.push(
            wrapCell(
              bi,
              `<rect x="${x}" y="${y}" width="${blockSize}" height="${blockSize}" rx="1" fill="${fill}"/>`,
            ),
          );
        }
      }

      const barTopY =
        rowsFilled > 0
          ? barBottomY - rowsFilled * blockSize - (rowsFilled - 1) * blockGap
          : barBottomY - 2;
      const numBucket = Math.min(23, idx * 2 + (rowsFilled > 0 ? 13 : 4));
      const numPath = wrapCell(
        numBucket,
        bank.addText(
          formatNumber(m.value),
          { font: "ibm-bold", x: cx, y: barTopY - 8, fontSize: 13.5, anchor: "middle" },
          { fill: theme.fg },
        ),
      );
      const lblPath = wrapCell(
        idx * 2,
        bank.addText(
          m.label,
          { font: "space-regular", x: cx, y: barBottomY + 18, fontSize: 10, letterSpacing: 0.4, anchor: "middle" },
          { fill: theme.fg },
        ),
      );

      return `  ${blocks.join("")}\n  ${numPath}\n  ${lblPath}`;
    })
    .join("\n");

  // Right column: 10x10 waffle grid + Space Mono legend
  const waffleSteps = [theme.r100, theme.r80, theme.r55, theme.r30, theme.r12];
  const langs = (stats.topLanguages || []).slice(0, 5);
  const cellCounts = allocateWaffleCounts(langs);

  const cellFills = [];
  cellCounts.forEach((count, langIdx) => {
    const color = waffleSteps[langIdx] || theme.r12;
    for (let k = 0; k < count; k += 1) {
      cellFills.push(color);
    }
  });
  while (cellFills.length < 100) {
    cellFills.push(theme.r12);
  }

  const waffleX = 412;
  const waffleY = 50;
  const wCell = 11;
  const wGap = 3;
  const wPitch = wCell + wGap; // 14px -> 137x137

  const waffleCells = [];
  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 10; col += 1) {
      const idx = row * 10 + col;
      const x = waffleX + col * wPitch;
      const y = waffleY + row * wPitch;
      const bi = Math.min(23, Math.floor((idx / 100) * 24));
      waffleCells.push(
        wrapCell(
          bi,
          `<rect x="${x}" y="${y}" width="${wCell}" height="${wCell}" rx="1.8" fill="${cellFills[idx]}"/>`,
        ),
      );
    }
  }

  let legendSvg = "";
  if (langs.length === 0) {
    legendSvg = wrapCell(
      2,
      bank.addText(
        "No public language data",
        { font: "space-regular", x: 568, y: 120, fontSize: 10.5, anchor: "start" },
        { fill: theme.r55 },
      ),
    );
  } else {
    legendSvg = langs
      .map((lang, i) => {
        const y = 66 + i * 26;
        const swatchFill = waffleSteps[i] || theme.r12;
        const namePath = bank.addText(
          truncateLabel(lang.name, 12),
          { font: "space-regular", x: 584, y, fontSize: 11, anchor: "start" },
          { fill: theme.fg },
        );
        const pctPath = bank.addText(
          `${lang.pct.toFixed(1)}%`,
          { font: "space-bold", x: 744, y, fontSize: 11, anchor: "end" },
          { fill: theme.fg },
        );
        const bi = Math.min(23, 2 + i * 4);
        return `  ${wrapCell(bi, `<rect x="568" y="${y - 8.5}" width="9" height="9" rx="1.5" fill="${swatchFill}"/>\n  ${namePath}\n  ${pctPath}`)}`;
      })
      .join("\n");
  }

  const css = buildCycleCss({
    prefix: "sg",
    buildBuckets: 24,
    buildStartMs: 150,
    buildEndMs: 2050,
  });
  const topOffset = 64;
  const heading = renderSectionHeading(bank, {
    headingText: "GITHUB_STATS",
    commandText: "gh api telemetry",
    yOff: 24,
    fg: theme.fg,
    r55: theme.r55,
    r100: theme.r100,
  });
  const svgH = height + topOffset;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${svgH}" viewBox="0 0 ${width} ${svgH}" role="img" aria-label="GITHUB_STATS — GitHub Stats and Top Languages for ${escapeXml(USERNAME)}">
  <defs>
    ${bank.renderDefs()}
  </defs>
  ${css}
  <rect width="${width}" height="${svgH}" fill="${theme.bg}"/>
  ${renderDividerMarkup({ yOff: 0, r30: theme.r30, r80: theme.r80 })}
  ${heading.markup}
  <g transform="translate(0,${topOffset})">
    <rect width="${width}" height="${height}" fill="${theme.bg}"/>
    ${wrapCell(0, `<rect x="16" y="17.5" width="5" height="5" fill="${theme.r100}"/>\n    ${statsHeading}\n    <line x1="20" y1="${barBottomY + 2}" x2="372" y2="${barBottomY + 2}" stroke="${theme.r30}" stroke-width="1"/>`)}
${barsSvg}
    ${wrapCell(1, `<line x1="392" y1="18" x2="392" y2="206" stroke="${theme.r30}" stroke-width="1"/>`)}
    ${wrapCell(0, `<rect x="412" y="17.5" width="5" height="5" fill="${theme.r100}"/>\n    ${langsHeading}`)}
    ${waffleCells.join("")}
${legendSvg}
  </g>
</svg>
`;
}

async function main() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    throw new Error("GITHUB_TOKEN (or GH_TOKEN) environment variable is required.");
  }

  const stats = await fetchUserStats(USERNAME, token);
  const svg = renderSvg(stats);

  if (/<text\b|<script\b|<foreignObject\b/i.test(svg)) {
    throw new Error("Disallowed <text>, <script>, or <foreignObject> detected in stats-hud.svg");
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, svg, "utf8");

  const bytes = Buffer.byteLength(svg, "utf8");
  console.log(`Stats HUD SVG written to ${OUTPUT_PATH} (${bytes} bytes)`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { renderSvg, computeScaleMax, allocateWaffleCounts };
