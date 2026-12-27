"use strict";
function coverageFigure(report) {
  const { a, b, design, minimum, target, results, version } = report;
  const escape = (value) =>
    String(value)
      .replace(/[\x00-\x1f]/g, " ")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const paired = design === "paired";
  const title = paired ? "Complete donor pairs" : "Donors in smaller group";
  const max = Math.max(1, ...results.map((r) => r.baseline));
  const width = 1000,
    height = 214 + results.length * 31;
  const text = (x, y, label, size = 16, align = "start", weight = 400) => {
    const length = [...String(label)].length;
    const limit = x === 32 && size === 16 ? 260 : 910;
    const fit =
      length * size * 0.62 > limit
        ? ' textLength="' + limit + '" lengthAdjust="spacingAndGlyphs"'
        : "";
    return (
      '<text x="' +
      x +
      '" y="' +
      y +
      '" font-size="' +
      size +
      '" text-anchor="' +
      align +
      '" font-weight="' +
      weight +
      '"' +
      fit +
      ">" +
      escape(label) +
      "</text>"
    );
  };
  const rect = (x, y, w, h, fill) =>
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" fill="' +
    fill +
    '"/>';
  const rows = results.map((r, i) => {
    const y = 145 + i * 31;
    return (
      text(32, y, r.name) +
      rect(310, y - 14, (490 * r.baseline) / max, 16, "#d6dce5") +
      rect(310, y - 14, (490 * r.n) / max, 16, "#193f99") +
      text(885, y, r.n, "16", "end", 700) +
      text(965, y, r.baseline, "16", "end")
    );
  });
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="' +
      height +
      '" viewBox="0 0 1000 ' +
      height +
      '" font-family="Arial,sans-serif" fill="#17243a">',
    "<title>" + title + "</title>",
    rect(0, 0, width, height, "white"),
    text(32, 43, title, 28, "start", 700),
    text(32, 73, a + " vs " + b + " · " + design + " design", 18),
    rect(310, 96, 14, 14, "#193f99"),
    text(332, 109, "≥ " + minimum + " cells", 15),
    rect(575, 96, 14, 14, "#d6dce5"),
    text(598, 109, "≥ 1 cell", 15),
    text(32, 109, "Cell type", 15),
    text(885, 109, "Retained", 15, "end"),
    text(965, 109, "At 1", 15, "end"),
    ...rows,
    rect(32, height - 62, 933, 1, "#d6dce5"),
    text(
      32,
      height - 36,
      "Thresholds apply per donor, condition and cell type. Target = " +
        target +
        ".",
      15,
    ),
    text(
      32,
      height - 15,
      "ReplicateMap " + version + " · Descriptive coverage only",
      13,
    ),
    "</svg>",
  ].join("\n");
}
