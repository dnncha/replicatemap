const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
async function run() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await page.goto(pathToFileURL(path.resolve("docs/index.html")).href);
    await page.click("#paste");
    await page.setInputFiles("#file", process.argv[2]);
    await page.selectOption("#unit", "cells");
    const start = performance.now();
    await page.click("#review");
    await page.waitForSelector(
      "#comparison:not([hidden]), #error:not(:empty)",
      { timeout: 180000 },
    );
    assert.equal(await page.innerText("#error"), "");
    await page.selectOption("#design", "independent");
    await page.click("#apply");
    const title = await page.innerText("#subtitle");
    assert.match(title, /6,348,631 cells · 74 donors · 31 cell types/);
    console.log("Browser", title, Math.round(performance.now() - start), "ms");
    await page.click('#trends [data-minimum="100"]');
    assert.equal(await page.inputValue("#minimum"), "100");
    await page.click("#export");
    const ready = page.waitForEvent("download");
    await page.click("#sweep");
    const file = await (await ready).path();
    const fs = require("node:fs");
    const core = require("../../docs/core.js");
    const input = core.read(
      fs.readFileSync("benchmark/atlas/whole-brain-perturb.csv", "utf8"),
      {
        donor: "donor",
        type: "cell_type",
        condition: "condition",
        count: "cells",
      },
    );
    const query = core.prepare(input, {
      a: "F",
      b: "M",
      design: "independent",
    });
    const expected =
      [1, 5, 10, 20, 50, 100]
        .map((minimum, i) =>
          core
            .csv(query({ minimum, target: 3 }))
            .split("\r\n")
            .slice(i ? 1 : 0, -1)
            .join("\r\n"),
        )
        .join("\r\n") + "\r\n";
    assert.equal(fs.readFileSync(file, "utf8"), expected);
    assert.deepEqual(errors, []);
    console.log("186 rows matched the aggregate table");
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
