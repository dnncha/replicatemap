const engine = require("playwright")[process.env.ENGINE || "chromium"];
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
async function run() {
  const browser = await engine.launch();
  try {
    for (const width of [1366, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      page.setDefaultTimeout(4000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("request", (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      await page.goto(pathToFileURL(path.resolve("docs/index.html")).href);
      assert.deepEqual(errors, []);
      const check = async (id, s) =>
        assert.ok(
          (await page.innerText(id)).includes(s),
          await page.innerText(id),
        );
      await check("#outcome", "6 of 18");
      await check("#detail", "1 / 3");
      if (process.env.SHOTS)
        console.log(
          "SHOT" +
            width +
            " " +
            (await page.screenshot({ type: "jpeg", quality: 70 })).toString(
              "base64",
            ),
        );
      const fit = async () =>
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await fit();
      await page.click('#trends [data-minimum="5"]');
      await check("#outcome", "8 of 18");
      await page.click('#detail [data-minimum="1"]');
      await check("#detail", "3 / 3");
      await page.click("#map button:text-is('Bipolar-2')");
      await check("#detail", "1,384");
      if (width === 390) {
        await page.click("#backTable");
        await page.click('[data-sort="name"]');
        assert.equal(
          await page.locator("tbody tr:first-child button").innerText(),
          "Amacrine",
        );
        await page.click("#view");
      }
      await page.click('[data-sort="cells"]');
      assert.equal(
        await page.locator("tbody tr:first-child button").innerText(),
        "Bipolar-2",
      );
      await page.click("#bloodDemo");
      await check("#subtitle", "1,248,980 cells");
      await check("#subtitle", "981 donors");
      await check("#detail", "CD4 TCM");
      await page.click("#view");
      await check("#map", "D0001");
      await fit();
      await page.click("#batchDemo");
      await check("#detail", "Donor dependent");
      await check("#detail", "D5");
      await check('#detail [data-minimum="5"]', "Separable");
      await check('#detail [data-minimum="10"]', "Donor dependent");
      await check("#auditSummary", "2 of 3");
      await check("#map", "Confounded");
      await fit();
      await page.fill("#minimum", "4");
      assert.equal(await page.innerText("#auditSummary"), "");
      await page.click("#isletsDemo");
      await check("#subtitle", "166,303 cells");
      await page.fill("#minimum", "50");
      await page.selectOption("#filter", "confounded");
      await check("#map", "Immune");
      await check("#detail", "cannot separate");
      await page.click("#view");
      await check("#map", "P01");
      await fit();
      await page.click("#retinaDemo");
      await page.click("#paste");
      await page.fill(
        "#raw",
        "donor,condition,cell_type,cells\nD,A,x,20\nE,B,x,40\nF,B,<img>,12",
      );
      await page.click("#next");
      await page.click("#review");
      await page.selectOption("#design", "paired");
      await page.click("#apply");
      await check("#error", "No donor IDs");
      await page.selectOption("#design", "independent");
      await page.click("#apply");
      await check("#subtitle", "72 cells");
      await fit();
      await page.fill("#search", "<img");
      await check("#map", "<img>");
      assert.equal(await page.locator("#map img").count(), 0);
      await page.click("#export");
      const download = page.waitForEvent("download");
      await page.click("#json");
      const saved = JSON.parse(
        fs.readFileSync(await (await download).path(), "utf8"),
      );
      assert.equal(saved.results.length, 2);
      assert.ok(!saved.ids);
      const figure = page.waitForEvent("download");
      await page.click("#figure");
      const svg = fs.readFileSync(await (await figure).path(), "utf8");
      assert.ok(svg.includes("&lt;img&gt;") && !svg.includes("<img>"));
      assert.ok(
        await page.evaluate(
          (text) =>
            !new DOMParser()
              .parseFromString(text, "image/svg+xml")
              .querySelector("parsererror"),
          svg,
        ),
      );
      await page.keyboard.press("Escape");
      await page.click("#reset");
      await page.click("#paste");
      await page.fill("#raw", "donor,condition,n\nD,A,30\nD,B,30");
      await page.click("#next");
      await page.selectOption("#unit", "counts");
      await page.click("#review");
      await check("#error", "column containing");
      await page.selectOption("#unit", "cells");
      await page.click("#review");
      await page.selectOption("#design", "paired");
      await page.click("#apply");
      await check("#subtitle", "2 cells");
      await page.click("#reset");
      await page.click("#paste");
      await page.setInputFiles("#file", "docs/retina.csv");
      await page.click("#review");
      await page.selectOption("#design", "paired");
      await page.click("#apply");
      await check("#outcome", "6 of 18");
      assert.deepEqual(errors, []);
      await page.goto(
        pathToFileURL(path.resolve("docs/index.html")).href + "#batch",
      );
      await page.reload();
      await check("#detail", "D5");
      await check('#detail [data-minimum="5"]', "Separable");
      await check('#detail [data-minimum="10"]', "Donor dependent");
      await page.click("#export");
      const roster = page.waitForEvent("download");
      await page.click("#roster");
      const details = fs.readFileSync(await (await roster).path(), "utf8");
      assert.ok(details.includes('"D5"') && details.includes('"below_cutoff"'));
      await page.goto(
        pathToFileURL(path.resolve("docs/index.html")).href + "#benchmark",
      );
      await page.reload();
      await check("#detail", "P35");
      await check("#detail", "V3 is the only batch");
      await check("#detail", "Cramér’s V = 0.750");
      await fit();
      await check("#map", "4 / 3");
      await page.click("#export");
      const sweep = page.waitForEvent("download");
      await page.click("#sweep");
      const profiles = fs
        .readFileSync(await (await sweep).path(), "utf8")
        .trim()
        .split("\r\n");
      assert.equal(profiles.length, 1 + 6 * 14);
      assert.ok(!profiles.join("").includes("P35"));
      const example = profiles.filter((line) =>
        line.includes('"Proliferating_Alpha"'),
      );
      assert.equal(example.length, 6);
      assert.ok(
        example.some(
          (line) =>
            line.includes('"20","3","Proliferating_Alpha"') &&
            line.includes('"fragile"') &&
            line.endsWith('"0.75"'),
        ),
      );
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width, "browser workflow passed");
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
