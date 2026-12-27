const fs = require("node:fs");
const { performance } = require("node:perf_hooks");
const core = require(process.argv[2] || "../docs/core.js");
const cohorts = process.env.COHORTS
  ? JSON.parse(fs.readFileSync(process.env.COHORTS, "utf8"))
  : require("./cohorts.json");
const cutoffs = [1, 5, 10, 20, 50, 100];
function load([name, file, a, b, design, adjusted]) {
  let text = fs.readFileSync(file, "utf8");
  if (name === "microglia_single_batch") {
    const [header, ...lines] = text.trim().split("\n");
    const ids = new Map();
    for (const line of lines) {
      const [, d, , k] = line.split(",");
      if (!ids.has(d)) ids.set(d, new Set());
      ids.get(d).add(k);
    }
    text = [
      header,
      ...lines.filter((s) => ids.get(s.split(",")[1]).size === 1),
    ].join("\n");
  }
  const mapping = {
    condition: name === "retina" ? "region" : "condition",
    type: "cell_type",
    donor: "donor",
    count: "cells",
    batch: adjusted ? "batch" : undefined,
  };
  const input = core.read(text, mapping);
  const config = { a, b, design, target: 3 };
  const prepared = core.prepare?.(input, config);
  return { name, input, config, prepared };
}
const jobs = cohorts.map(load);
function run(list, levels) {
  const all = [];
  for (const j of list)
    for (const minimum of levels) {
      const report = j.prepared
        ? j.prepared({ minimum, target: 3 })
        : core.compare(j.input, { ...j.config, minimum });
      all.push(report);
    }
  return all;
}
function time(list, levels, rebuild = false) {
  let checksum = 0;
  const ms = [];
  for (let i = 0; i < 14; i++) {
    const start = performance.now();
    const reports = run(
      rebuild
        ? list.map((j) => ({
            ...j,
            prepared: core.prepare?.(j.input, j.config),
          }))
        : list,
      levels,
    );
    const elapsed = performance.now() - start;
    if (i >= 5) ms.push(elapsed);
    for (const r of reports)
      for (const v of r.results)
        checksum += v.audit.rank + v.audit.critical.length;
  }
  return { ms, checksum };
}
const samples = time(jobs, cutoffs);
const rebuilt = time(jobs, cutoffs, true);
const basic = time(
  jobs.filter((j) => j.config.design === "independent"),
  [1],
);
const output = run(jobs, cutoffs).flatMap(({ results }, i) =>
  results.map((r) => [
    Math.floor(i / cutoffs.length),
    cutoffs[i % cutoffs.length],
    r.name,
    r.audit.profiles,
    r.audit.rank,
    r.audit.estimable,
    r.audit.critical,
    r.left,
    r.right,
    r.audit.status,
  ]),
);
const receipt = { node: process.version, samples, rebuilt, basic, output };
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(receipt));
console.log(
  JSON.stringify({
    version: run(jobs.slice(0, 1), [1])[0].version,
    designs: output.length,
    samples,
    basic,
  }),
);
