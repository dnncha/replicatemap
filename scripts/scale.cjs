const core = require("../docs/core.js");
const { strict: assert } = require("node:assert");
const { performance } = require("node:perf_hooks");
const lines = ["donor,condition,cell_type,batch,cells"];
for (let t = 0; t < 20; t++) {
  for (let d = 0; d < 10000; d++) {
    const k = d % 50;
    const other = d === 9999 && t % 2 === 1 ? k : k + 1;
    lines.push([d, "A", t, k, 20].join(","), [d, "B", t, other, 20].join(","));
  }
}
const text = lines.join("\n");
const start = performance.now();
const data = core.read(text, {
  donor: "donor",
  condition: "condition",
  type: "cell_type",
  batch: "batch",
  count: "cells",
});
const parsed = performance.now();
const times = [];
for (let i = 0; i < 7; i++) {
  const before = performance.now();
  const report = core.compare(data, {
    a: "A",
    b: "B",
    design: "paired",
    minimum: 10 + i,
  });
  times.push(performance.now() - before);
  for (const r of report.results) {
    assert.equal(r.n, 10000);
    assert.equal(r.audit.status, Number(r.name) % 2 ? "fragile" : "confounded");
    assert.deepEqual(r.audit.critical, Number(r.name) % 2 ? ["9999"] : []);
  }
}
console.log(
  JSON.stringify({
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    rows: data.rows,
    cells: data.total,
    parseMs: Math.round(parsed - start),
    comparisonMs: times.map(Math.round),
    medianMs: Math.round(times.sort((a, b) => a - b)[3]),
    peakRSSMiB: Math.round(process.resourceUsage().maxRSS / 1024),
  }),
);
