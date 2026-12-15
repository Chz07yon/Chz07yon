/**
 * Shared deterministic seeded SVG animation helper for Chz07yon/Chz07yon.
 *
 * Implements a one-shot BUILD (~2s) animation that freezes in the built state (`forwards`)
 * using pure CSS @keyframes inside @media (prefers-reduced-motion: no-preference),
 * leaving the fully built static state as default styling.
 */

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedName) {
  let state = hashString(String(seedName)) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledBuckets(count, numBuckets, seedName) {
  const rng = createRng(seedName);
  const indices = Array.from({ length: count }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  const out = new Array(count);
  for (let rank = 0; rank < count; rank += 1) {
    out[indices[rank]] = Math.min(numBuckets - 1, Math.floor((rank / Math.max(1, count)) * numBuckets));
  }
  return out;
}

function fmtPct(v) {
  return Number(v.toFixed(2));
}

function buildCycleCss({
  prefix,
  buildBuckets = 16,
  buildStartMs = 150,
  buildEndMs = 2000,
  fadeMs = 90,
  extraRules = "",
}) {
  const lines = [
    `.${prefix}b{opacity:0;animation:${prefix}in ${fadeMs}ms linear forwards}`,
    `@keyframes ${prefix}in{0%{opacity:0}100%{opacity:1} }`,
  ];
  for (let i = 0; i < buildBuckets; i += 1) {
    const tMs = buildBuckets === 1 ? buildStartMs : buildStartMs + (i / (buildBuckets - 1)) * (buildEndMs - buildStartMs);
    lines.push(`.${prefix}b${i}{animation-delay:${Math.round(tMs)}ms}`);
  }

  if (extraRules) {
    lines.push(extraRules);
  }

  return `<style>
    @media (prefers-reduced-motion: no-preference) {
      ${lines.join("\n      ")}
    }
  </style>`;
}

function buildSquareMask({
  maskId,
  prefix,
  bands,
  cellSize = 14,
  buildBuckets = 16,
  clearBuckets = 16,
  buildBucketOffset = 0,
  buildBucketSpan = null,
  seedName,
  mode = "scatter",
}) {
  const rng = createRng(`${seedName}:mask:${mode}`);
  const cells = [];
  const span = Math.max(1, buildBucketSpan == null ? buildBuckets - buildBucketOffset : buildBucketSpan);

  for (const band of bands) {
    const cols = Math.max(1, Math.ceil(band.w / cellSize));
    const rows = Math.max(1, Math.ceil(band.h / cellSize));
    const rowIdx = band.rowIdx || 0;
    const rowCount = Math.max(1, band.rowCount || 1);

    for (let r = 0; r < rows; r += 1) {
      const cy = Number((band.y + r * cellSize).toFixed(1));
      const ch = Number(Math.min(cellSize + 0.3, band.y + band.h - cy + 0.3).toFixed(1));
      for (let c = 0; c < cols; c += 1) {
        const cx = Number((band.x + c * cellSize).toFixed(1));
        const cw = Number(Math.min(cellSize + 0.3, band.x + band.w - cx + 0.3).toFixed(1));

        let localIdx = 0;
        if (mode === "row-stagger") {
          const base = rowCount <= 1 ? 0 : (rowIdx / (rowCount - 1)) * 0.72;
          const jitter = rng() * 0.28;
          localIdx = Math.min(span - 1, Math.floor((base + jitter) * span));
        } else if (mode === "wipe-ltr") {
          const colFrac = cols <= 1 ? 0 : c / (cols - 1);
          const frac = Math.min(0.999, colFrac * 0.85 + rng() * 0.15);
          localIdx = Math.min(span - 1, Math.floor(frac * span));
        } else {
          localIdx = Math.min(span - 1, Math.floor(rng() * span));
        }

        const bi = Math.min(buildBuckets - 1, buildBucketOffset + localIdx);
        cells.push({ cx, cy, cw, ch, bi });
      }
    }
  }

  const maskBody = cells
    .map(
      (cell) =>
        `<rect class="${prefix}b ${prefix}b${cell.bi}" x="${cell.cx}" y="${cell.cy}" width="${cell.cw}" height="${cell.ch}"/>`,
    )
    .join("");

  return `<mask id="${maskId}" fill="#fff">${maskBody}</mask>`;
}

module.exports = {
  createRng,
  shuffledBuckets,
  buildCycleCss,
  buildSquareMask,
};
