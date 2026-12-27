#!/usr/bin/env node
const { createReadStream } = require("node:fs");
const { parseArgs } = require("node:util");
const core = require("./docs/core.js");
async function run() {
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
          "batch",
          "a",
          "b",
          "design",
          "minimum",
          "target",
        ].map((k) => [k, { type: "string" }]),
      ),
      roster: { type: "boolean" },
      csv: { type: "boolean" },
      details: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.error(
      "node cli.cjs FILE --donor COL --condition COL --a LABEL --b LABEL --design paired|independent [--type COL] [--batch COL] [--count COL | --id COL] [--minimum 10] [--target 3] [--csv | --details | --roster]",
    );
    process.exit(values.help ? 0 : 2);
  }
  const { donor, condition, type, count, id, batch } = values;
  if ([values.csv, values.details, values.roster].filter(Boolean).length > 1)
    throw Error("Choose one export format.");
  const data = await core.readStream(
    positionals[0] === "-" ? process.stdin : createReadStream(positionals[0]),
    { donor, condition, type, count, id, batch },
  );
  const report = core.compare(data, values);
  process.stdout.write(
    values.roster
      ? core.roster(report)
      : values.csv
        ? core.csv(report)
        : JSON.stringify(
            values.details ? report : core.summary(report),
            null,
            2,
          ) + "\n",
  );
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 2;
});
