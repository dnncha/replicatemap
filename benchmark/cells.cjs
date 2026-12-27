const fs = require("node:fs");
const { performance } = require("node:perf_hooks");
const core = require("../docs/core.js");
const jobs = JSON.parse(
  fs.readFileSync(process.env.work + "/cells.json", "utf8"),
);
function audit() {
  const output = [];
  for (const [index, text, a, b, adjusted] of jobs) {
    const input = core.read(text, {
      donor: "donor",
      condition: "condition",
      type: "cell_type",
      batch: adjusted ? "batch" : undefined,
    });
    const report = core.compare(input, {
      a,
      b,
      design: "independent",
      minimum: 1,
      target: 3,
    });
    for (const r of report.results)
      output.push([
        index,
        r.name,
        r.cells,
        r.left,
        r.right,
        r.audit.estimable,
        r.meets && r.audit.estimable,
        r.audit.cramersV,
      ]);
  }
  return output;
}
const ms = [];
let output;
for (let i = 0; i < 9; i++) {
  const start = performance.now();
  output = audit();
  if (i >= 2) ms.push(performance.now() - start);
}
fs.writeFileSync(
  process.env.work + "/cells-results.json",
  JSON.stringify({ ms, output }),
);
