/**
 * Shared deterministic seeded SVG animation helper for Chz07yon/Chz07yon.
 *
 * Implements the ~11s BUILD (~2s) -> HOLD (~7s) -> CLEAR (~1.5s) -> PAUSE (~0.5s)
 * infinite cycle using pure CSS @keyframes inside @media (prefers-reduced-motion: no-preference),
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
  cycleMs = 11000,
  buildBuckets = 16,
  clearBuckets = 16,
  buildStartMs = 150,
  buildEndMs = 2000,
  clearStartMs = 9000,
  clearEndMs = 10500,
  stepFadePct = 0.85,
  extraRules = "",
}) {
  const holdEndPct = fmtPct(((clearEndMs + 120) / cycleMs) * 100);
  const resetPct = fmtPct(Math.min(99.4, holdEndPct + 0.8));

  const lines = [];
  for (let i = 0; i < buildBuckets; i += 1) {
    const tMs = buildBuckets === 1 ? buildStartMs : buildStartMs + (i / (buildBuckets - 1)) * (buildEndMs - buildStartMs);
    const startPct = fmtPct((tMs / cycleMs) * 100);
    const onPct = fmtPct(startPct + stepFadePct);
    lines.push(
      `.${prefix}b${i}{opacity:0;animation:${prefix}bf${i} ${cycleMs}ms linear infinite}@keyframes ${prefix}bf${i}{0%,${startPct}%{opacity:0}${onPct}%,${holdEndPct}%{opacity:1}${resetPct}%,100%{opacity:0} }`,
    );
  }

  for (let j = 0; j < clearBuckets; j += 1) {
    const tMs = clearBuckets === 1 ? clearStartMs : clearStartMs + (j / (clearBuckets - 1)) * (clearEndMs - clearStartMs);
    const cStartPct = fmtPct((tMs / cycleMs) * 100);
    const cOffPct = fmtPct(Math.min(holdEndPct - 0.25, cStartPct + stepFadePct));
    lines.push(
      `.${prefix}c${j}{opacity:0;animation:${prefix}cf${j} ${cycleMs}ms linear infinite}@keyframes ${prefix}cf${j}{0%{opacity:0}0.8%,${cStartPct}%{opacity:1}${cOffPct}%,100%{opacity:0} }`,
    );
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

  const clearAssign = shuffledBuckets(cells.length, clearBuckets, `${seedName}:clear`);
  const maskBody = cells
    .map(
      (cell, idx) =>
        `<g class="${prefix}b${cell.bi}"><rect class="${prefix}c${clearAssign[idx]}" x="${cell.cx}" y="${cell.cy}" width="${cell.cw}" height="${cell.ch}"/></g>`,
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
