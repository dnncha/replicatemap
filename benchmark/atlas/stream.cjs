const core = require("../../docs/core.js");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const [path, table] = process.argv.slice(2);
const [, , a, b, design] = require("./cohorts.json").find(
  (row) => row[1] === table,
);
const cols = { donor: "donor", condition: "condition", type: "cell_type" };
function run(data) {
  const query = core.prepare(data, { a, b, design });
  return [1, 5, 10, 20, 50, 100].map(
    (minimum) => query({ minimum, target: 3 }).results,
  );
}
async function measure() {
  const ms = [];
  let results, data;
  for (let pass = 0; pass < 3; pass++) {
    const start = performance.now();
    data = await core.readStream(
      fs.createReadStream(path, { highWaterMark: 1048576 }),
      cols,
    );
    results = run(data);
    ms.push(performance.now() - start);
    const counts = core.read(fs.readFileSync(table, "utf8"), {
      ...cols,
      count: "cells",
    });
    assert.equal(counts.total, data.rows);
    const ref = run(counts);
    for (const group of [results, ref])
      for (const types of group)
        for (const row of types)
          row.counts.sort((x, y) => x.id.localeCompare(y.id));
    assert.deepEqual(results, ref);
  }
  console.log(
    "STREAM",
    JSON.stringify({
      table,
      rows: data.rows,
      bytes: fs.statSync(path).size,
      types: results[0].length,
      ids: data.donors,
      ms,
      median: [...ms].sort((a, b) => a - b)[1],
      peakRSSKiB: process.resourceUsage().maxRSS,
      engine: createHash("sha256")
        .update(fs.readFileSync("docs/core.js"))
        .digest("hex"),
    }),
  );
}
measure().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
