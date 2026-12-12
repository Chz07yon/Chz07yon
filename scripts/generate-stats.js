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
        stargazerCount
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
    issues {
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
  let totalStars = 0;
  let commitsThisYear = 0;
  let pullRequests = 0;
  let issues = 0;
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
      issues = user.issues.totalCount;
    }

    for (const repo of user.repositories.nodes) {
      totalStars += repo.stargazerCount || 0;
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
    totalStars,
    commitsThisYear,
    pullRequests,
    issues,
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

  const statRows = [
    ["PUBLIC REPOS", formatNumber(stats.publicRepos)],
    ["TOTAL STARS", formatNumber(stats.totalStars)],
    ["COMMITS THIS YEAR", formatNumber(stats.commitsThisYear)],
    ["PULL REQUESTS", formatNumber(stats.pullRequests)],
    ["ISSUES", formatNumber(stats.issues)],
  ];

  const statRowsSvg = statRows
    .map(([label, value], i) => {
      const y = 78 + i * 26;
      const lineSvg =
        i < statRows.length - 1
          ? `<line x1="54" y1="${y + 8}" x2="468" y2="${y + 8}" stroke="${theme.border}" stroke-opacity="0.38" stroke-width="1"/>`
          : "";
      const labelPath = bank.addText(
        label,
        { font: "space-bold", x: 54, y, fontSize: 12, letterSpacing: 0.5, anchor: "start" },
        { fill: "#D4A62A" },
      );
      const colonPath = bank.addText(
        ":",
        { font: "space-regular", x: 236, y, fontSize: 12, anchor: "start" },
        { fill: "#8a8a8a" },
      );
      const valPath = bank.addText(
        value,
        { font: "space-bold", x: 468, y, fontSize: 12.5, anchor: "end" },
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
  const trackX = 660;
  const trackW = 218;

  let langsSvg = "";
  if (stats.topLanguages.length === 0) {
    langsSvg = bank.addText(
      "No public language data available",
      { font: "space-regular", x: 739, y: 130, fontSize: 12, anchor: "middle" },
      { fill: "#8a8a8a" },
    );
  } else {
    langsSvg = stats.topLanguages
      .map((lang, i) => {
        const y = 78 + i * 26;
        const barY = y - 9;
        const fillW = Math.max(4, Math.round((lang.pct / 100) * (trackW - 2)));
        const pctLabel = `${lang.pct.toFixed(1)}%`;
        const barColor = rampColors[i] || theme.border;
        const glowAttr = i <= 1 ? ' filter="url(#accent-glow)"' : "";
        const langPath = bank.addText(
          truncateLabel(lang.name, 14),
          { font: "space-bold", x: 532, y, fontSize: 11.5, anchor: "start" },
          { fill: "#EFE3CC" },
        );
        const pctPath = bank.addText(
          pctLabel,
          { font: "space-regular", x: 946, y, fontSize: 11.5, anchor: "end" },
          { fill: "#EFE3CC" },
        );
        return `
    ${langPath}
    <rect x="${trackX}" y="${barY}" width="${trackW}" height="10" rx="2" fill="#15100F" stroke="${theme.border}" stroke-width="1"/>
    <rect x="${trackX + 1}" y="${barY + 1}" width="${fillW}" height="8" rx="1.5" fill="${barColor}"${glowAttr}/>
    ${pctPath}`;
      })
      .join("");
  }

  const statsHeading = bank.addText(
    "STATS",
    { font: "ibm-bold", x: 66, y: 42, fontSize: 13, letterSpacing: 1.4, anchor: "start" },
    { fill: "#EFE3CC" },
  );
  const handlePath = bank.addText(
    `@${USERNAME}`,
    { font: "space-regular", x: 468, y: 42, fontSize: 11, anchor: "end" },
    { fill: "#D4A62A" },
  );
  const langsHeading = bank.addText(
    "TOP_LANGUAGES",
    { font: "ibm-bold", x: 544, y: 42, fontSize: 13, letterSpacing: 1.4, anchor: "start" },
    { fill: "#EFE3CC" },
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="220" viewBox="0 0 1000 220" role="img" aria-label="GitHub Stats and Top Languages for ${escapeXml(USERNAME)}">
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
  <rect width="1000" height="220" fill="#0F0D0C"/>
  <rect width="1000" height="220" fill="url(#stats-aura)"/>

  <!-- Brass HUD corner brackets -->
  <g fill="none" stroke="#D4A62A" stroke-width="2" stroke-linecap="square" filter="url(#gold-glow)">
    <path d="M 16 40 L 16 12 L 44 12"/>
    <path d="M 956 12 L 984 12 L 984 40"/>
    <path d="M 16 180 L 16 208 L 44 208"/>
    <path d="M 956 208 L 984 208 L 984 180"/>
  </g>

  <!-- Center bridge link -->
  <line x1="500" y1="24" x2="500" y2="196" stroke="${theme.border}" stroke-opacity="0.55" stroke-width="1"/>
  <circle cx="500" cy="110" r="2.2" fill="#D4A62A"/>

  <!-- Left Panel: STATS -->
  <g>
    <rect x="32" y="18" width="458" height="184" rx="4" fill="url(#panel-glass)" stroke="${theme.border}" stroke-width="1"/>
    <line x1="46" y1="19" x2="476" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <rect x="54" y="31" width="4" height="14" rx="1" fill="#D4A62A" filter="url(#gold-glow)"/>
    ${statsHeading}
    ${handlePath}
    <line x1="54" y1="53" x2="468" y2="53" stroke="${theme.border}" stroke-width="1"/>
    ${statRowsSvg}
  </g>

  <!-- Right Panel: TOP_LANGUAGES -->
  <g>
    <rect x="510" y="18" width="458" height="184" rx="4" fill="url(#panel-glass)" stroke="${theme.border}" stroke-width="1"/>
    <line x1="524" y1="19" x2="954" y2="19" stroke="#EFE3CC" stroke-opacity="0.08" stroke-width="1"/>
    <rect x="532" y="31" width="4" height="14" rx="1" fill="${theme.accent}" filter="url(#accent-glow)"/>
    ${langsHeading}
    <line x1="532" y1="53" x2="946" y2="53" stroke="${theme.border}" stroke-width="1"/>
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
