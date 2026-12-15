/**
 * Generated 5x7 dot-matrix bitmap glyph set for Chz07yon/Chz07yon.
 * Used for big dot-matrix headers (e.g. CHRIS) and numerals/tags with
 * rounded-square LED cells and optional 12% off-pixel backdrop matrices.
 */

const GLYPHS_5X7 = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  " ": ["000", "000", "000", "000", "000", "000", "000"],
  ".": ["0", "0", "0", "0", "0", "0", "1"],
  "-": ["0000", "0000", "0000", "1111", "0000", "0000", "0000"],
  "_": ["0000", "0000", "0000", "0000", "0000", "0000", "1111"],
  ":": ["0", "0", "1", "0", "1", "0", "0"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
};

function buildTextBitmap(text, gapCols = 1) {
  const chars = String(text).toUpperCase().split("");
  const rows = Array.from({ length: 7 }, () => []);
  chars.forEach((ch, idx) => {
    const glyph = GLYPHS_5X7[ch] || GLYPHS_5X7[" "];
    for (let r = 0; r < 7; r += 1) {
      for (const bit of glyph[r]) {
        rows[r].push(bit === "1" ? 1 : 0);
      }
      if (idx < chars.length - 1) {
        for (let g = 0; g < gapCols; g += 1) rows[r].push(0);
      }
    }
  });
  return { cols: rows[0].length, rows: 7, bitmap: rows };
}

function renderDotMatrix({
  text,
  x,
  y,
  cellSize = 10,
  pitch = 13,
  rx = 2.2,
  onFill = "#EFE3CC",
  offFill = "{{R12}}",
  gapCols = 1,
  padCols = 2,
  padRows = 1,
  patternId = "dm-off",
  unitId = "dm-cell",
  groupByCol = false,
  colClassPrefix = "dm-c",
  wrapCellFn = null,
}) {
  const { cols, rows, bitmap } = buildTextBitmap(text, gapCols);
  const totalCols = cols + padCols * 2;
  const totalRows = rows + padRows * 2;
  const totalW = Number(((totalCols - 1) * pitch + cellSize).toFixed(1));
  const totalH = Number(((totalRows - 1) * pitch + cellSize).toFixed(1));

  const defs = [
    `<rect id="${unitId}" width="${cellSize}" height="${cellSize}" rx="${rx}"/>`,
    offFill
      ? `<pattern id="${patternId}" x="${x}" y="${y}" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse"><rect width="${cellSize}" height="${cellSize}" rx="${rx}" fill="${offFill}"/></pattern>`
      : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  const offBg = offFill
    ? `<rect x="${x}" y="${y}" width="${totalW}" height="${totalH}" fill="url(#${patternId})"/>`
    : "";

  const litCells = [];
  const activeCols = [];
  if (groupByCol) {
    for (let c = 0; c < cols; c += 1) {
      const cx = Number((x + (c + padCols) * pitch).toFixed(1));
      const colUses = [];
      for (let r = 0; r < rows; r += 1) {
        if (bitmap[r][c] === 1) {
          const cy = Number((y + (r + padRows) * pitch).toFixed(1));
          colUses.push(`<use href="#${unitId}" x="${cx}" y="${cy}"/>`);
        }
      }
      if (colUses.length > 0) {
        activeCols.push(c);
        litCells.push(`<g class="${colClassPrefix} ${colClassPrefix}${c}">${colUses.join("")}</g>`);
      }
    }
  } else {
    let idx = 0;
    for (let r = 0; r < rows; r += 1) {
      const cy = Number((y + (r + padRows) * pitch).toFixed(1));
      for (let c = 0; c < cols; c += 1) {
        if (bitmap[r][c] === 1) {
          const cx = Number((x + (c + padCols) * pitch).toFixed(1));
          const el = `<use href="#${unitId}" x="${cx}" y="${cy}"/>`;
          litCells.push(wrapCellFn ? wrapCellFn(el, { r, c, cx, cy, index: idx }) : el);
          idx += 1;
        }
      }
    }
  }

  return {
    cols,
    activeCols,
    width: totalW,
    height: totalH,
    defs,
    markup: `${offBg}\n  <g fill="${onFill}">${litCells.join("")}</g>`,
  };
}

module.exports = {
  GLYPHS_5X7,
  buildTextBitmap,
  renderDotMatrix,
};
