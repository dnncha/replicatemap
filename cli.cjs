#!/usr/bin/env node
const { readFileSync } = require("node:fs");
const { parseArgs } = require("node:util");
const core = require("./docs/core.js");
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        [
          "donor",
          "condition",
          "type",
          "count",
          "id",
          "a",
          "b",
          "design",
          "minimum",
          "target",
        ].map((k) => [k, { type: "string" }]),
      ),
      csv: { type: "boolean" },
      details: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.error(
      "node cli.cjs FILE --donor COL --condition COL --a LABEL --b LABEL --design paired|independent [--type COL] [--count COL | --id COL] [--minimum 10] [--target 3] [--csv | --details]",
    );
    process.exit(values.help ? 0 : 2);
  }
  const { donor, condition, type, count, id } = values;
  if (values.csv && values.details) throw Error("Choose CSV or detailed JSON.");
  const data = core.read(
    readFileSync(positionals[0] === "-" ? 0 : positionals[0], "utf8"),
    { donor, condition, type, count, id },
  );
  const report = core.compare(data, values);
  process.stdout.write(
    values.csv
      ? core.csv(report)
      : JSON.stringify(
          values.details ? report : core.summary(report),
          null,
          2,
        ) + "\n",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
