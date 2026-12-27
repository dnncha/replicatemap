"use strict";
const $ = (id) => document.getElementById(id);
const on = (id, fn, event = "click") => $(id).addEventListener(event, fn);
const fmt = (n) => n.toLocaleString("en-US");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const core = ReplicateMap;
let current,
  draft,
  report,
  selected,
  page = 0,
  offset = 0;
const paired = () => report.design === "paired";
const unit = () => (paired() ? "pairs" : "donors per group");
const meets = () => report.results.filter((r) => r.meets).length;
const valid = () =>
  ["minimum", "target"].every(
    (id) => $(id).checkValidity() && Number.isSafeInteger(+$(id).value),
  );
function calculate(data, config) {
  return core.compare(data, {
    ...config,
    minimum: $("minimum").value,
    target: $("target").value,
  });
}
function load(data, config, preferred) {
  if (!valid())
    throw Error(
      "Close this dialog and enter valid cell and donor thresholds first.",
    );
  const next = calculate(data.input, config);
  current = data;
  report = next;
  selected = preferred || next.results[0].name;
  page = offset = 0;
  $("filter").value = "all";
  $("search").value = "";
  $("source").textContent = data.example
    ? "Worked example · Human retina"
    : data.name;
  $("reset").hidden = !!data.example;
  $("title").textContent = next.a + " vs " + next.b;
  $("a").textContent = "A · " + next.a;
  $("b").textContent = "B · " + next.b;
  $("subtitle").textContent =
    (paired() ? "Paired" : "Independent") +
    " · " +
    fmt(next.cells) +
    " cells · " +
    fmt(next.ids.length) +
    " donors · " +
    next.results.length +
    " cell types" +
    (next.total !== next.cells
      ? " · " + fmt(next.total - next.cells) + " cells outside comparison"
      : "");
  $("citation").innerHTML = data.example
    ? 'Example from <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC6596422/" target="_blank" rel="noreferrer">Voigt et al. (2019)</a> · Counts derived from <a href="https://cells.ucsc.edu/?ds=human-fovea-periphery" target="_blank" rel="noreferrer">UCSC Cell Browser</a>. Original cluster labels retained, including region-specific clusters. This illustrates coverage only. <a href="retina.csv" download>Get CSV ↓</a>'
    : "Counts are summed within each donor and condition. Missing combinations display as zero. Check for duplicate rows and consistent IDs.";
  $("targetLabel").textContent = paired() ? "Target pairs" : "Target per group";
  $("hint").textContent =
    "Choose a row to inspect it. " +
    (paired()
      ? "Both conditions must reach the minimum for a pair to count."
      : "Each group must reach the donor target.") +
    " Targets describe coverage only, not statistical power.";
  render();
}
function example() {
  $("minimum").value = 10;
  $("target").value = 3;
  const mapping = {
    donor: "donor",
    condition: "region",
    type: "cell_type",
    count: "cells",
  };
  load(
    {
      example: true,
      name: "retina.csv",
      text: retina,
      input: core.read(retina, mapping),
    },
    { a: "fovea", b: "peripheral", design: "paired" },
    "RGC",
  );
}
function render() {
  const { results, target } = report;
  const lost = results.filter((r) => !r.meets && r.baseline >= target).length;
  $("outcome").innerHTML =
    "<strong>" +
    meets() +
    " of " +
    results.length +
    "</strong> types meet target<small>" +
    lost +
    " fall below target when moving from 1 to " +
    fmt(report.minimum) +
    " cells.</small>";
  $("export").disabled = false;
  table();
}
function tile(n, side) {
  return (
    '<span class="tile ' +
    side +
    (n === 0 ? " zero" : n < report.minimum ? " low" : "") +
    '" title="' +
    esc(side === "a" ? report.a : report.b) +
    " · " +
    fmt(n) +
    ' cells">' +
    (n ? fmt(n) : "–") +
    "</span>"
  );
}
function table() {
  const query = $("search").value.trim().toLowerCase(),
    filter = $("filter").value;
  const ordered = current.example
    ? report.results
        .slice()
        .sort((x, y) => Number(y.name === "RGC") - Number(x.name === "RGC"))
    : report.results;
  const rows = ordered.filter(
    (r) =>
      r.name.toLowerCase().includes(query) &&
      {
        all: true,
        met: r.meets,
        below: !r.meets,
        lost: !r.meets && r.baseline >= report.target,
      }[filter],
  );
  if (page >= rows.length) page = 0;
  const visible = rows.slice(page, page + 40);
  const ids = report.ids.slice(offset, offset + 30);
  if (!visible.some((r) => r.name === selected)) selected = visible[0]?.name;
  const content = visible
    .map((r) => {
      const counts = new Map(r.counts.map((d) => [d.id, d]));
      const cells = ids
        .map((id) => {
          const d = counts.get(id);
          return (
            '<td><div class="tiles">' +
            tile(d?.x || 0, "a") +
            tile(d?.y || 0, "b") +
            "</div></td>"
          );
        })
        .join("");
      return (
        '<tr class="' +
        (r.name === selected ? "active" : "") +
        '"><th scope="row"><button aria-pressed="' +
        (r.name === selected) +
        '">' +
        esc(r.name) +
        '</button></th><td class="' +
        (r.meets ? "met" : "below") +
        '"><b>' +
        (paired() ? r.n : r.left + " / " + r.right) +
        "</b> " +
        (r.meets ? "✓" : "↓") +
        "</td>" +
        cells +
        "<td>" +
        fmt(r.cells) +
        "</td></tr>"
      );
    })
    .join("");
  $("map").innerHTML = visible.length
    ? '<thead><tr><th scope="col">Cell type</th><th scope="col">' +
      (paired() ? "Pairs" : "A / B") +
      "</th>" +
      ids.map((id) => '<th scope="col">' + esc(id) + "</th>").join("") +
      '<th scope="col">Cells</th></tr></thead><tbody>' +
      content +
      "</tbody>"
    : "";
  const detail = () => inspect(visible.find((r) => r.name === selected));
  $("map")
    .querySelectorAll("tbody tr")
    .forEach((row, i) => {
      row.onclick = () => {
        selected = visible[i].name;
        $("map")
          .querySelectorAll("tbody tr")
          .forEach((tr) => {
            tr.classList.toggle("active", tr === row);
            tr.querySelector("button").setAttribute("aria-pressed", tr === row);
          });
        detail();
        if (matchMedia("(max-width:880px)").matches)
          $("detail").scrollIntoView({ block: "nearest" });
      };
    });
  $("pager").textContent = rows.length
    ? page + 1 + "–" + (page + visible.length) + " of " + rows.length + " types"
    : "No matches. Change the search or filter.";
  function move(label, fn) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => {
      fn();
      table();
      $("map").parentElement.scrollTo(0, 0);
    };
    $("pager").append(button);
  }
  if (page) move("Previous types", () => (page -= 40));
  if (page + 40 < rows.length) move("Next types", () => (page += 40));
  if (offset) move("Previous donors", () => (offset -= 30));
  if (offset + 30 < report.ids.length)
    move("Next donors", () => (offset += 30));
  detail();
}
function inspect(r) {
  const box = $("detail");
  if (!r) {
    box.textContent = "Select a matching cell type to see its coverage.";
    return;
  }
  const { target, minimum } = report;
  const levels = [
    ...new Set([1, 5, 10, 20, 50, minimum, r.ceiling].filter(Boolean)),
  ].sort((a, b) => a - b);
  const bars = levels
    .map((k) => {
      let x = 0,
        y = 0,
        together = 0;
      for (const d of r.counts) {
        if (d.x >= k) x++;
        if (d.y >= k) y++;
        if (d.x >= k && d.y >= k) together++;
      }
      const n = paired() ? together : Math.min(x, y);
      return (
        '<div class="strip ' +
        (k === minimum ? "current" : "") +
        '"><span>≥ ' +
        fmt(k) +
        '</span><meter aria-label="Donor support" min="0" max="' +
        Math.max(1, r.baseline) +
        '" value="' +
        n +
        '"></meter><b>' +
        n +
        "</b></div>"
      );
    })
    .join("");
  const lost = r.counts.filter(
    (d) => d.x && d.y && Math.min(d.x, d.y) < minimum,
  );
  const why =
    paired() && lost.length
      ? "<h3>Pairs lost at this cutoff</h3><p>" +
        lost
          .slice(0, 5)
          .map((d) => esc(d.id) + " (" + fmt(d.x) + " / " + fmt(d.y) + ")")
          .join(", ") +
        (lost.length > 5 ? " and " + (lost.length - 5) + " more" : "") +
        "</p>"
      : "";
  const boundary =
    r.ceiling === null
      ? "Even one cell per condition leaves fewer than " +
        target +
        " " +
        unit() +
        "."
      : "The highest cutoff that keeps " +
        target +
        " " +
        unit() +
        " is <b>" +
        fmt(r.ceiling) +
        " cells</b>.";
  box.innerHTML =
    '<div class="eyebrow">Selected cell type</div><h2>' +
    esc(r.name) +
    "</h2><p>" +
    fmt(r.cells) +
    ' cells before filtering</p><div class="rule"></div><div class="big ' +
    (r.meets ? "met" : "below") +
    '">' +
    r.n +
    " <span> / " +
    target +
    "</span></div><b>" +
    (paired() ? "pairs vs target" : "smaller group vs target") +
    " · " +
    (r.meets ? "target met" : "below target") +
    "</b><p>" +
    r.left +
    " donors in A · " +
    r.right +
    " in B</p>" +
    why +
    '<div class="rule"></div><h3>What if the cutoff changes?</h3><p>Cells required → ' +
    (paired() ? "complete pairs" : "smaller group size") +
    "</p>" +
    bars +
    "<p>" +
    boundary +
    "</p>";
}
function step(id) {
  for (const name of ["entry", "columns", "comparison"])
    $(name).hidden = name !== id;
  $("error").textContent = "";
  $("importer").scrollTop = 0;
}
function attempt(fn) {
  try {
    $("error").textContent = "";
    fn();
  } catch (e) {
    $("error").textContent = e.message;
  }
}
function select(id, options, value, empty) {
  const el = $(id);
  el.replaceChildren();
  if (empty) el.add(new Option(empty, ""));
  for (const s of options) el.add(new Option(s, s));
  if (value && options.includes(value)) el.value = value;
}
function units() {
  const count = $("unit").value === "counts";
  $("countLabel").hidden = !count;
  $("idLabel").hidden = count || !$("unit").value;
  $("warning").textContent = !$("unit").value
    ? "Check the first row and confirm what it represents."
    : count
      ? "Counts are summed across rows for the same donor, condition and type. Use cell counts, never gene counts."
      : "Each row counts once. Select a globally unique cell ID to check for duplicates.";
}
function columns() {
  const h = core.headers(draft.text);
  const guess = (pattern) =>
    h.find((k) => pattern.test(k.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const m = draft.input?.mapping || {
    donor: guess(/^(donor|subject|patient|individual)(id)?$/),
    condition: guess(/^(condition|group|region|treatment|status|timepoint)$/),
    type: guess(/^(celltype|cluster|annotation|seuratclusters)$/),
    count: guess(/^(cells|ncells|cellcount|numberofcells)$/),
  };
  for (const id of ["donor", "condition", "type", "count", "id"])
    select(
      id,
      h,
      m[id],
      id === "type"
        ? "All cells together"
        : id === "id"
          ? "Skip duplicate check"
          : "Choose column",
    );
  $("unit").value = m.count ? "counts" : draft.input ? "cells" : "";
  const first = core.firstRow(draft.text);
  $("preview").textContent =
    "First row · " +
    h.map((key, i) => key + " = " + (first[i] || "—")).join("  /  ");
  $("filename").textContent = draft.name + " · Verify the column choices.";
  units();
  step("columns");
}
function comparison(config = {}) {
  const { rows, total, conditions } = draft.input;
  $("facts").textContent =
    fmt(rows) +
    " rows · " +
    fmt(total) +
    " cells · Only the two chosen conditions will count.";
  select("left", conditions, config.a || conditions[0]);
  select("right", conditions, config.b || conditions[1]);
  $("design").value = config.design || "";
  step("comparison");
}
function start(pasting) {
  draft = null;
  step("entry");
  $("importer").showModal();
  if (pasting) $("raw").focus();
  else $("file").click();
}
on("open", () => start(false));
on("paste", () => start(true));
on(
  "file",
  async () => {
    const file = $("file").files[0];
    if (!file) return;
    if (file.size > 67108864) {
      $("error").textContent = "Use a CSV or TSV up to 64 MiB.";
      return;
    }
    try {
      const text = await file.text();
      if ($("importer").open && $("file").files[0] === file)
        attempt(() => {
          draft = { name: file.name, text };
          columns();
        });
    } catch {
      $("error").textContent =
        "Could not read the file. Try pasting the table.";
    }
  },
  "change",
);
on("next", () =>
  attempt(() => {
    draft = { name: "Pasted table", text: $("raw").value };
    columns();
  }),
);
on("unit", units, "change");
on("back", () => {
  $("file").value = "";
  step("entry");
});
on("review", () =>
  attempt(() => {
    if (!$("unit").value) throw Error("Choose what each row represents.");
    if ($("unit").value === "counts" && !$("count").value)
      throw Error("Choose the column containing cell counts.");
    const mapping = {};
    for (const id of [
      "donor",
      "condition",
      "type",
      $("unit").value === "counts" ? "count" : "id",
    ])
      if ($(id).value) mapping[id] = $(id).value;
    draft.input = core.read(draft.text, mapping);
    comparison();
  }),
);
on("remap", columns);
on("apply", () =>
  attempt(() => {
    load(draft, {
      a: $("left").value,
      b: $("right").value,
      design: $("design").value,
    });
    $("importer").close();
  }),
);
on("edit", () => {
  draft = { ...current };
  comparison(report);
  $("importer").showModal();
});
on(
  "importer",
  () => {
    draft = null;
    $("file").value = "";
    $("raw").value = "";
    for (const el of $("importer").querySelectorAll(
      "select:not(#unit):not(#design)",
    ))
      el.replaceChildren();
    $("filename").textContent = "";
    $("preview").textContent = "";
    $("error").textContent = "";
  },
  "close",
);
on("reset", example);
for (const id of ["minimum", "target"])
  on(
    id,
    () => {
      const ok = valid();
      $("export").disabled = !ok;
      if (!ok) {
        $("outcome").textContent =
          "Enter whole numbers. Use ≥1 cell and ≥2 donors. Map shows previous settings.";
        return;
      }
      report = calculate(current.input, report);
      render();
    },
    "input",
  );
for (const id of ["search", "filter"])
  on(
    id,
    () => {
      page = 0;
      table();
    },
    "input",
  );
for (const el of document.querySelectorAll(".close"))
  el.onclick = () => el.closest("dialog").close();
for (const id of ["guide", "methods"]) on(id, () => $("help").showModal());
on("export", () => {
  const { a, b, design, minimum, target, cells, ids, results } = report;
  $("note").value =
    "We assessed donor coverage with ReplicateMap v" +
    report.version +
    " (" +
    design +
    " design, " +
    a +
    " vs " +
    b +
    ", " +
    fmt(cells) +
    " cells across " +
    ids.length +
    " donors). We summed cells by donor, condition and cell type. At a minimum of " +
    minimum +
    " cells per donor per condition, " +
    meets() +
    " of " +
    results.length +
    " cell types retained at least " +
    target +
    " " +
    unit() +
    ". " +
    (paired()
      ? "Only donors meeting the cutoff in both conditions counted. "
      : "") +
    "This is a descriptive coverage check, not a power analysis.";
  $("copy").textContent = "Copy note";
  $("downloads").showModal();
});
on("copy", async () => {
  try {
    await navigator.clipboard.writeText($("note").value);
    $("copy").textContent = "Copied";
  } catch {
    $("note").select();
    $("copy").textContent = "Selection ready to copy";
  }
});
on(
  "downloads",
  () => {
    $("note").value = "";
  },
  "close",
);
function save(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = "replicatemap-" + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
on("figure", () =>
  save("coverage.svg", coverageFigure(report), "image/svg+xml"),
);
on("csv", () => save("summary.csv", core.csv(report), "text/csv"));
on("json", () =>
  save(
    "summary.json",
    JSON.stringify(core.summary(report), null, 2),
    "application/json",
  ),
);
on("full", () =>
  save("donors.json", JSON.stringify(report, null, 2), "application/json"),
);
example();
