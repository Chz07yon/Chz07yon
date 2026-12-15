const { measureTextWidth } = require("./text-to-path");

/**
 * Renders the 24px horizontal divider rule with center registration reticle.
 */
function renderDividerMarkup({ yOff = 0, r30 = "{{R30}}", r80 = "{{R80}}" } = {}) {
  const cy = yOff + 12;
  return [
    `<line x1="16" y1="${cy}" x2="368" y2="${cy}" stroke="${r30}" stroke-width="1"/>`,
    `<line x1="392" y1="${cy}" x2="744" y2="${cy}" stroke="${r30}" stroke-width="1"/>`,
    `<circle cx="380" cy="${cy}" r="4" fill="none" stroke="${r80}" stroke-width="1"/>`,
    `<line x1="373" y1="${cy}" x2="387" y2="${cy}" stroke="${r80}" stroke-width="1"/>`,
    `<line x1="380" y1="${yOff + 5}" x2="380" y2="${yOff + 19}" stroke="${r80}" stroke-width="1"/>`,
    `<circle cx="380" cy="${cy}" r="1.2" fill="${r80}"/>`,
  ].join("\n  ");
}

/**
 * Renders the 40px section heading bar (accent square, IBM Plex Mono heading,
 * Space Mono command, optional count badge, and optional blinking cursor).
 */
function renderSectionHeading(
  bank,
  {
    headingText,
    commandText,
    countText = "",
    yOff = 0,
    fg = "{{FG}}",
    r55 = "{{R55}}",
    r100 = "{{R100}}",
    blinkCursor = false,
  },
) {
  const headingPath = bank.addText(
    headingText,
    { font: "ibm-bold", x: 30, y: yOff + 25.5, fontSize: 15, letterSpacing: 1.4, anchor: "start" },
    { fill: fg },
  );
  const nameW = measureTextWidth(headingText, { font: "ibm-bold", fontSize: 15, letterSpacing: 1.4 });
  const cmdX = Math.round(30 + nameW + 16);
  const cmdPath = bank.addText(
    commandText,
    { font: "space-regular", x: cmdX, y: yOff + 25, fontSize: 10.5, letterSpacing: 0.45, anchor: "start" },
    { fill: r55 },
  );
  const cmdW = measureTextWidth(commandText, { font: "space-regular", fontSize: 10.5, letterSpacing: 0.45 });

  let countPath = "";
  if (countText) {
    const countX = Math.round(cmdX + cmdW + 12);
    countPath = `\n  ${bank.addText(
      countText,
      { font: "space-bold", x: countX, y: yOff + 25, fontSize: 10.5, letterSpacing: 0.45, anchor: "start" },
      { fill: r100 },
    )}`;
  }

  let cursorCssRule = "";
  let cursorMarkup = "";
  if (blinkCursor) {
    const curX = Math.round(cmdX + cmdW + 5);
    cursorCssRule = `.hk-cur{animation:hkBlink 1s steps(1,end) infinite}@keyframes hkBlink{0%{opacity:1}50%{opacity:0} }`;
    cursorMarkup = `\n  <rect class="hk-cur" x="${curX}" y="${yOff + 25}" width="7" height="2" fill="${r100}"/>`;
  }

  const markup = `<rect x="16" y="${yOff + 17}" width="6" height="6" fill="${r100}"/>\n  ${headingPath}\n  ${cmdPath}${countPath}${cursorMarkup}`;
  return { markup, cursorCssRule };
}

module.exports = {
  renderDividerMarkup,
  renderSectionHeading,
};
