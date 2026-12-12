#!/usr/bin/env node
/**
 * Fetches GitHub statistics and top 5 languages for chz07yon via the
 * GitHub GraphQL API and writes a static 1000x220 HUD SVG (stats-hud.svg).
 */

const fs = require("fs");
const path = require("path");
const { createGlyphBank } = require("./text-to-path");
const themesConfig = require("./themes.json");

const USERNAME = process.env.GITHUB_USERNAME || "Chz07yon";
const OUTPUT_PATH = process.argv[2] || "out/stats-hud.svg";
// Matches entries listed in assets/templates/hackathons.svg (4) and projects.svg (3)
const HACKATHONS_ENTERED = 4;
const LIVE_PROJECTS = 3;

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
  return str.slice(0, maxLen - 1) + "…";
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function renderSvg(stats, explicitTheme) {
  const themeName = resolveActiveTheme(explicitTheme);
  const theme = themesConfig.themes[themeName];
  const bank = createGlyphBank("sg");

  const width = 640;
  const height = 458;

  const statRows = [
    ["PUBLIC REPOS", formatNumber(stats.publicRepos)],
    ["HACKATHONS ENTERED", formatNumber(stats.hackathonsEntered ?? HACKATHONS_ENTERED)],
    ["COMMITS THIS YEAR", formatNumber(stats.commitsThisYear)],
    ["PULL REQUESTS", formatNumber(stats.pullRequests)],
    ["LIVE PROJECTS", formatNumber(stats.liveProjects ?? LIVE_PROJECTS)],
  ];

  const statRowsSvg = statRows
    .map(([label, value], i) => {
      const y = 84 + i * 28;
      const lineSvg =
        i < statRows.length - 1
          ? `<line x1="44" y1="${y + 10}" x2="596" y2="${y + 10}" stroke="${theme.border}" stroke-opacity="0.38" stroke-width="1"/>`
          : "";
      const labelPath = bank.addText(
        label,
        { font: "space-bold", x: 44, y, fontSize: 17.5, letterSpacing: 0.4, anchor: "start" },
        { fill: "#D4A62A" },
      );
      const colonPath = bank.addText(
        ":",
        { font: "space-regular", x: 274, y, fontSize: 17.5, anchor: "start" },
        { fill: "#8a8a8a" },
      );
      const valPath = bank.addText(
        value,
        { font: "space-bold", x: 596, y, fontSize: 18, anchor: "end" },
        { fill: "#EFE3CC" },
      );
      return `
    ${labelPath}
    ${colonPath}
    ${valPath}
    ${lineSvg}`;
    })
    .join("");

  // Theme border-to-accent rank ramp (rank 0 = brightest accent, rank 4 = deep border)
  const rampColors = theme.statsRamp;
  const trackX = 224;
  const trackW = 282;

  let langsSvg = "";
  if (stats.topLanguages.length === 0) {
    langsSvg = bank.addText(
      "No public language data available",
      { font: "space-regular", x: 320, y: 360, fontSize: 17.5, anchor: "middle" },
      { fill: "#8a8a8a" },
    );
  } else {
    langsSvg = stats.topLanguages
      .map((lang, i) => {
        const y = 308 + i * 28;
        const barY = y - 12;
        const fillW = Math.max(6, Math.round((lang.pct / 100) * (trackW - 2)));
        const pctLabel = `${lang.pct.toFixed(1)}%`;
        const barColor = rampColors[i] || theme.border;
        const glowAttr = i <= 1 ? ' filter="url(#accent-glow)"' : "";
        const langPath = bank.addText(
          truncateLabel(lang.name, 14),
          { font: "space-bold", x: 44, y, fontSize: 17.5, anchor: "start" },
          { fill: "#EFE3CC" },
        );
        const pctPath = bank.addText(
          pctLabel,
          { font: "space-regular", x: 596, y, fontSize: 17.5, anchor: "end" },
          { fill: "#EFE3CC" },
        );
        return `
    ${langPath}
    <rect x="${trackX}" y="${barY}" width="${trackW}" height="12" rx="2" fill="#15100F" stroke="${theme.border}" stroke-width="1"/>
    <rect x="${trackX + 1}" y="${barY + 1}" width="${fillW}" height="10" rx="1.5" fill="${barColor}"${glowAttr}/>
    ${pctPath}`;
      })
      .join("");
  }

  const statsHeading = bank.addText(
    "STATS",
    { font: "ibm-bold", x: 58, y: 42, fontSize: 19, letterSpacing: 1.4, anchor: "start" },
    { fill: "#EFE3CC" },
  );
  const handlePath = bank.addText(
    `@${USERNAME}`,
    { font: "space-regular", x: 596, y: 42, fontSize: 17, anchor: "end" },
    { fill: "#D4A62A" },
  );
  const langsHeading = bank.addText(
    "TOP_LANGUAGES",
    { font: "ibm-bold", x: 58, y: 266, fontSize: 19, letterSpacing: 1.4, anchor: "start" },
    { fill: "#EFE3CC" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub Stats and Top Languages for ${escapeXml(USERNAME)}">
  <defs>
    <radialGradient id="stats-aura" cx="50%" cy="50%" r="58%">
      <stop offset="0%" stop-color="${theme.border}" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="panel-glass" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#171211" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#0F0D0C" stop-opacity="0.88"/>
    </linearGradient>
    <filter id="gold-glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    <filter id="accent-glow" x="-15%" y="-60%" width="130%" height="220%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    ${bank.renderDefs()}
  </defs>

  <!-- Self-contained solid background -->
  <rect width="${width}" height="${height}" fill="#0F0D0C"/>
  <rect width="${width}" height="${height}" fill="url(#stats-aura)"/>

  <!-- Brass HUD corner brackets -->
  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 10 38 L 10 10 L 38 10"/>
    <path d="M 602 10 L 630 10 L 630 38"/>
    <path d="M 10 ${height - 38} L 10 ${height - 10} L 38 ${height - 10}"/>
    <path d="M 602 ${height - 10} L 630 ${height - 10} L 630 ${height - 38}"/>
  </g>

  <!-- Top Panel: STATS -->
  <g>
    <rect x="22" y="16" width="596" height="202" rx="4" fill="url(#panel-glass)" stroke="${theme.border}" stroke-width="1"/>
    <line x1="36" y1="17" x2="604" y2="17" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <rect x="44" y="28" width="4" height="16" rx="1" fill="#D4A62A" filter="url(#gold-glow)"/>
    ${statsHeading}
    ${handlePath}
    <line x1="44" y1="56" x2="596" y2="56" stroke="${theme.border}" stroke-width="1"/>
    ${statRowsSvg}
  </g>

  <!-- Center bridge link -->
  <line x1="36" y1="229" x2="604" y2="229" stroke="${theme.border}" stroke-opacity="0.55" stroke-width="1"/>
  <circle cx="320" cy="229" r="2.5" fill="#D4A62A"/>

  <!-- Bottom Panel: TOP_LANGUAGES -->
  <g>
    <rect x="22" y="240" width="596" height="202" rx="4" fill="url(#panel-glass)" stroke="${theme.border}" stroke-width="1"/>
    <line x1="36" y1="241" x2="604" y2="241" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <rect x="44" y="252" width="4" height="16" rx="1" fill="${theme.accent}" filter="url(#accent-glow)"/>
    ${langsHeading}
    <line x1="44" y1="280" x2="596" y2="280" stroke="${theme.border}" stroke-width="1"/>
    ${langsSvg}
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

module.exports = { renderSvg };
