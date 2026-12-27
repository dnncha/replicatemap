const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { read, compare, summary, csv, headers } = require("../docs/core.js");
const mapping = {
  donor: "donor",
  condition: "region",
  type: "cell_type",
  count: "cells",
};
const retina = fs.readFileSync("docs/retina.csv", "utf8");
const dataset = read(retina, mapping);
const config = { a: "fovea", b: "peripheral", design: "paired" };
test("worked example agrees with independently tabulated source", () => {
  assert.equal(
    fs.readFileSync("docs/example.js", "utf8"),
    "const retina = `" + retina + "`\n",
  );
  for (const [minimum, expected] of [
    [1, 13],
    [5, 8],
    [10, 6],
    [20, 3],
    [50, 2],
  ]) {
    const report = compare(dataset, { ...config, minimum });
    assert.equal(report.cells, 8217);
    assert.equal(report.results.length, 18);
    assert.equal(report.results.filter((r) => r.meets).length, expected);
    const rgc = report.results.find((r) => r.name === "RGC");
    assert.equal(rgc.cells, 326);
    assert.equal(rgc.ceiling, 1);
    assert.equal(rgc.baseline, 3);
    assert.equal(rgc.n, [18, 1, 3].filter((k) => k >= minimum).length);
  }
});
const basic = { donor: "d", condition: "c" };
const spec = { a: "A", b: "B", design: "paired", minimum: 1, target: 2 };
test("quoted delimiters, doubled quotes, BOM, tabs, no trailing newline", () => {
  const data = read('\ufeffd\tc\tt\r\n"1"\tA\t"a""b,c"\r\n1\tB\t"a""b,c"', {
    ...basic,
    type: "t",
  });
  assert.equal(compare(data, spec).results[0].name, 'a"b,c');
  assert.deepEqual(headers('"a,b",d'), ["a,b", "d"]);
});
test("duplicate rows add cells without inflating donors, exclude third condition", () => {
  const d = read("d,c\n1,A\n1,A\n1,B\n2,B\n3,C", basic);
  const r = compare(d, spec);
  assert.equal(r.cells, 4);
  assert.equal(r.total, 5);
  assert.equal(r.results[0].n, 1);
  assert.equal(r.results[0].ceiling, null);
  assert.equal(compare(d, { ...spec, minimum: 2 }).results[0].n, 0);
});
test("reused IDs across different types block independence before filtering", () => {
  const d = read("d,c,t\n1,A,x\n1,B,y", { ...basic, type: "t" });
  assert.throws(
    () => compare(d, { ...spec, design: "independent", minimum: 10 }),
    /both conditions/,
  );
  assert.deepEqual(
    compare(d, spec).results.map((r) => r.n),
    [0, 0],
  );
});
test("zero counts, unequal independent groups, ceiling and excluded types", () => {
  const d = read(
    "d,c,t,n\n1,A,x,20\n1,B,x,0\n2,A,x,14\n3,B,x,6\n4,B,x,9\n5,B,x,1\n6,C,y,8",
    { ...basic, type: "t", count: "n" },
  );
  assert.throws(() => compare(d, spec), /No donor/);
  const r = compare(d, { ...spec, design: "independent" });
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].ceiling, 6);
  assert.equal(r.results[0].n, 2);
  assert.equal(r.results[0].right, 3);
});
test("reject malformed and ambiguous inputs", () => {
  for (const t of [
    "d,c\n,A\nx,B",
    "d,c\nx,NA\nx,B",
    "d,d\nx,A\nx,B",
    "d,c\n1,A,3\n2,B",
    'd,c\nx,A\n"x,B',
    'd,c\n1,A\n2,"B"x',
  ])
    assert.throws(() => read(t, basic));
  for (const n of ["", "-2", "2.1", "1e2", "9007199254740992"])
    assert.throws(() =>
      read("d,c,n\nx,A,1\nx,B," + n, { ...basic, count: "n" }),
    );
  assert.throws(
    () => read("d,c,id\nx,A,0\nx,B,0", { ...basic, id: "id" }),
    /Repeated/,
  );
  for (const change of [
    { target: 1 },
    { minimum: 0 },
    { a: config.b },
    { design: "other" },
  ])
    assert.throws(() => compare(dataset, { ...config, ...change }));
});
test("summary excludes IDs, CSV protects formula prefixes", () => {
  const d = read("d,c,t\nsecret,A,=1\nsecret,B,=1", { ...basic, type: "t" });
  const r = compare(d, spec);
  assert.ok(!JSON.stringify(summary(r)).includes("secret"));
  assert.ok(csv(r).includes('"\'=1"'));
});
test("command line and browser share results", () => {
  const output = execFileSync(process.execPath, [
    "cli.cjs",
    "docs/retina.csv",
    "--donor",
    "donor",
    "--condition",
    "region",
    "--type",
    "cell_type",
    "--count",
    "cells",
    "--a",
    "fovea",
    "--b",
    "peripheral",
    "--design",
    "paired",
  ]);
  assert.deepEqual(JSON.parse(output), summary(compare(dataset, config)));
});
test("cutoff boundary agrees with direct enumeration across paired and independent designs", () => {
  for (const design of ["paired", "independent"])
    for (let i = 1; i <= 50; i++) {
      const rows = ["d,c,n"];
      for (let j = 1; j <= 7; j++)
        rows.push(
          j + ",A," + ((i * j + 1) % 13),
          (design === "paired" ? j : j + 7) + ",B," + ((j * 7 + i) % 11),
        );
      const data = read(rows.join("\n"), { ...basic, count: "n" });
      for (const target of [2, 3, 6]) {
        const base = { ...spec, design, target };
        const ceiling = compare(data, base).results[0].ceiling;
        for (let minimum = 1; minimum <= 14; minimum++) {
          const r = compare(data, { ...base, minimum }).results[0];
          const x = r.counts.filter((d) => d.x >= minimum),
            y = r.counts.filter((d) => d.y >= minimum);
          const n =
            design === "paired"
              ? x.filter((d) => y.includes(d)).length
              : Math.min(x.length, y.length);
          assert.equal(r.n, n);
          assert.equal(minimum <= ceiling, n >= target);
        }
      }
    }
});
const batchMap = { ...basic, batch: "k" };
function pairedRuns(edges) {
  const rows = edges.flatMap(([a, b], i) => [i + ",A," + a, i + ",B," + b]);
  return compare(read(["d,c,k", ...rows].join("\n"), batchMap), spec).results[0]
    .audit;
}
test("a shared batch across groups can still be confounded after pairing", () => {
  const a = pairedRuns(["ab", "bc", "ab", "bc"]);
  assert.equal(a.status, "confounded");
  assert.equal(a.residualDf, 2);
  const b = pairedRuns(["ab", "bc", "ac", "ab", "bc"]);
  assert.equal(b.status, "fragile");
  assert.deepEqual(b.critical, ["2"]);
});
test("disconnected batch terms can be redundant without masking condition", () => {
  const a = pairedRuns(["aa", "bb", "cc"]);
  assert.equal(a.redundant, 2);
  assert.equal(a.status, "supported");
  assert.equal(a.rank, 4);
  assert.equal(a.residualDf, 2);
});
test("mixed-batch profile fails explicitly", () => {
  assert.throws(
    () => read("d,c,k\n1,A,x\n1,A,y\n1,B,z", batchMap),
    /combines batches/,
  );
});
test("summary excludes donor identifiers even when a donor anchors the comparison", () => {
  const data = read("d,c,k\nsecret,A,x\n2,A,y\n3,B,x\n4,B,x", batchMap);
  const report = compare(data, { ...spec, design: "independent" });
  assert.deepEqual(report.results[0].audit.critical, ["secret"]);
  assert.ok(!JSON.stringify(summary(report)).includes("secret"));
  assert.ok(!csv(report).includes("secret"));
});
test("offline examples match their downloadable tables", () => {
  const expected = ["islets", "simulation"]
    .map(
      (k) =>
        "const " +
        k +
        " = `" +
        fs.readFileSync("docs/" + k + ".csv", "utf8") +
        "`\n",
    )
    .join("");
  assert.equal(fs.readFileSync("docs/examples.js", "utf8"), expected);
});
test("donor roster distinguishes low, missing partner and retained profiles", () => {
  const text = require("../docs/core.js").roster(compare(dataset, config));
  const rows = text.split("\r\n").filter((x) => x.startsWith('"RGC"'));
  assert.equal(rows.length, 6);
  for (const decision of ["retained", "incomplete_pair", "below_cutoff"])
    assert.equal(rows.filter((x) => x.includes(decision)).length, 2);
});
