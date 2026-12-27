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
let sortKey = "",
  direction = 1,
  overview = false,
  current,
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
    (id) =>
      $(id).checkValidity() &&
      /^\d+$/.test($(id).value) &&
      Number.isSafeInteger(+$(id).value),
  );
function calculate(evaluate) {
  return evaluate({ minimum: $("minimum").value, target: $("target").value });
}
const statuses = {
  missing: "Missing group",
  confounded: "Confounded",
  saturated: "No residual df",
  fragile: "Donor dependent",
  supported: "Separable",
};
function auditPanel(r) {
  const {
    status,
    critical,
    profiles,
    rank,
    residualDf,
    batchLevels,
    redundant,
  } = r.audit;
  const adjusted = report.mapping.batch;
  const descriptions = {
    missing: paired()
      ? "No donor reaches the minimum in both conditions."
      : "At least one group has no donors at this cutoff.",
    confounded:
      "The condition label can be reproduced by " +
      (paired() ? "donor and batch together" : "batch alone") +
      ". The model cannot separate their effects.",
    saturated:
      "There are as many fitted parameters as observations. The model cannot estimate residual variance.",
    fragile:
      "Removing any donor listed below makes the condition effect impossible to estimate.",
    supported:
      "The model can estimate the condition effect after removing any one donor.",
  };
  const model =
    (paired() ? "Donor + " : "") + (adjusted ? "Batch + " : "") + "Condition";
  const risk = critical.length
    ? '<h3>Essential donors</h3><div class="ids">' +
      critical.map((id) => "<b>" + esc(id) + "</b>").join(" ") +
      "</div>"
    : "";
  const warning = redundant
    ? '<p class="below">' +
      redundant +
      " redundant batch term(s). The full formula needs reparameterization even if the condition is separable.</p>"
    : "";
  const rows = new Map();
  if (adjusted) {
    for (const d of r.counts) {
      if (paired() && Math.min(d.x, d.y) < report.minimum) continue;
      for (const [batch, n, j] of [
        [d.batchA, d.x, 0],
        [d.batchB, d.y, 1],
      ]) {
        if (n < report.minimum) continue;
        if (!rows.has(batch)) rows.set(batch, [0, 0]);
        rows.get(batch)[j]++;
      }
    }
  }
  if (adjusted && !paired() && status === "fragile") {
    const shared = [...rows].find(([, v]) => v[0] && v[1]);
    if (shared) {
      const [batch, [x, y]] = shared;
      const group =
        x === 1 && y === 1
          ? "each condition"
          : esc(x === 1 ? report.a : report.b);
      descriptions.fragile =
        esc(batch) +
        " is the only batch containing both conditions. Just one donor represents " +
        group +
        " in that batch.";
    }
  }
  const distribution = rows.size
    ? '<details open><summary>Profiles by batch</summary><div class="batchlist">' +
      [...rows]
        .map(
          ([key, [x, y]]) =>
            "<div><span>" +
            esc(key) +
            "</span><b>A " +
            x +
            "</b><b>B " +
            y +
            "</b></div>",
        )
        .join("") +
      "</div></details>"
    : "";
  return (
    '<div class="audit"><div class="eyebrow">' +
    model +
    '</div><h3 class="' +
    (status === "supported" ? "met" : "below") +
    '">' +
    statuses[status] +
    "</h3><p>" +
    descriptions[status] +
    "</p>" +
    risk +
    warning +
    distribution +
    (r.audit.cramersV != null
      ? "<p>Cramér’s V = " +
        r.audit.cramersV.toFixed(3) +
        "</p><small>0 = balanced proportions, 1 = complete separation. Rounded to three decimals.</small>"
      : "") +
    "<details><summary>Model details</summary><p>" +
    profiles +
    " profiles · rank " +
    rank +
    " · " +
    residualDf +
    " residual df</p><p>" +
    (adjusted
      ? batchLevels + " levels of " + esc(adjusted) + "."
      : "No batch column selected.") +
    "</p></details></div>"
  );
}
function bloodTable([groups, counts]) {
  const lines = ["cell_type,donor,condition,cells"];
  for (const [label, row] of Object.entries(counts))
    row.forEach((value, i) => {
      if (value)
        lines.push(
          [label, "D" + String(i + 1).padStart(4, "0"), groups[i], value].join(
            ",",
          ),
        );
    });
  return lines.join("\n") + "\n";
}
function blood() {
  const text = bloodTable(bloodAtlas);
  $("minimum").value = 10;
  $("target").value = 100;
  load(
    {
      example: "blood",
      name: "blood.csv",
      text,
      input: core.read(text, {
        donor: "donor",
        condition: "condition",
        type: "cell_type",
        count: "cells",
      }),
    },
    { a: "female", b: "male", design: "independent" },
    "CD4 TCM",
  );
}
function demo(kind, benchmark = false) {
  if (kind === "retina") return example();
  const islet = kind === "islets";
  const text = islet ? islets : simulation;
  const mapping = {
    donor: "donor",
    condition: "condition",
    type: "cell_type",
    count: "cells",
    batch: "batch",
  };
  $("minimum").value = benchmark ? 20 : 10;
  $("target").value = 3;
  load(
    {
      example: kind,
      pin: benchmark ? "Proliferating_Alpha" : null,
      name: islet ? "islets.csv" : "simulation.csv",
      text,
      input: core.read(text, mapping),
    },
    {
      a: islet ? "ND" : "Control",
      b: benchmark ? "PD" : islet ? "T2D" : "Case",
      design: "independent",
    },
    benchmark ? "Proliferating_Alpha" : islet ? "Mast" : "Bridge",
  );
}

function load(data, config, preferred) {
  if (!valid())
    throw Error(
      "Close this dialog and enter valid cell and donor thresholds first.",
    );
  const evaluate = core.prepare(data.input, config);
  const next = calculate(evaluate);
  data.evaluate = evaluate;
  sortKey = "";
  overview = next.ids.length > 5;
  current = data;
  report = next;
  selected = preferred || next.results[0].name;
  page = offset = 0;
  $("filter").value = "all";
  $("search").value = "";
  $("source").textContent = data.example
    ? {
        retina: "Human retina",
        blood: "Human blood",
        islets: "Human islets",
        simulation: "Simulated batches",
      }[data.example]
    : data.name;
  $("demos").hidden = !data.example;
  for (const [id, k] of [
    ["retinaDemo", "retina"],
    ["isletsDemo", "islets"],
    ["bloodDemo", "blood"],
    ["batchDemo", "simulation"],
  ])
    $(id).setAttribute("aria-pressed", data.example === k);
  $("reset").hidden = !!data.example;
  $("title").textContent =
    data.example === "retina" && next.a === "fovea" && next.b === "peripheral"
      ? "Fovea vs peripheral retina"
      : next.a + " vs " + next.b;
  $("source").hidden = data.example === "retina";

  $("a").textContent = "A  " + next.a;
  $("b").textContent = "B  " + next.b;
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
    ? 'Source <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC6596422/" target="_blank" rel="noreferrer">Voigt et al. (2019)</a> · <a href="https://cells.ucsc.edu/?ds=human-fovea-periphery" target="_blank" rel="noreferrer">UCSC Cell Browser</a> · <a href="retina.csv" download>Download counts</a>'
    : "Counts are summed within each donor and condition. Missing combinations display as zero. Check for duplicate rows and consistent IDs.";
  if (data.example === "islets")
    $("citation").innerHTML =
      'Human islet atlas · ND = non-diabetic, PD = prediabetic, T2D = type 2 diabetes. The batch column records sequencing chemistry. Counts derived from <a target="_blank" rel="noreferrer" href="https://cells.ucsc.edu/?ds=pancreas-diabetes+integrated">UCSC</a> · <a target="_blank" rel="noreferrer" href="https://doi.org/10.1038/s44318-026-00744-w">Original study</a> · <a href="islets.csv" download>Download counts</a>';
  if (data.example === "blood")
    $("citation").innerHTML =
      'Blood atlas · <a target="_blank" rel="noreferrer" href="https://cells.ucsc.edu/?ds=eqtl-autoimmune">UCSC metadata</a> · Sex labels and predicted cell types follow the source. Sample IDs have been recoded. <a href="https://raw.githubusercontent.com/dnncha/replicatemap/v1.3.0/benchmark/atlas/eqtl-autoimmune.csv" target="_blank" rel="noreferrer">Count table</a>';
  if (data.example === "simulation")
    $("citation").innerHTML =
      'Synthetic illustration. Change the minimum from 10 to 4. Donors D4 and D5 connect conditions across runs. <a href="simulation.csv" download>Download counts</a>';
  $("targetLabel").textContent = paired() ? "Target pairs" : "Target per group";
  $("hint").textContent = paired()
    ? "Per donor in each condition."
    : "Count donors separately in each condition.";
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
      example: "retina",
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
    "</strong> cell types meet the target" +
    (lost
      ? ' <button class="link" id="showLost">' +
        lost +
        " lost at this cutoff</button>"
      : "");
  if (lost) on("showLost", () => showFilter("lost"));
  const flagged = results.filter(
    (r) => r.meets && (r.audit.status !== "supported" || r.audit.redundant),
  ).length;
  $("auditSummary").innerHTML = flagged
    ? '<button class="link" id="showFlags">' +
      flagged +
      " of " +
      meets() +
      " with model warnings</button>"
    : "";
  if (flagged) on("showFlags", () => showFilter("flagged"));
  const cutoffs = [...new Set([1, 5, 10, 20, 50, 100, report.minimum])].sort(
    (a, b) => a - b,
  );
  $("trends").innerHTML =
    "<span>Types at target<small>by min. cells</small></span>" +
    cutoffs
      .map((k) => {
        const n = results.reduce(
          (sum, r) => sum + Number(r.ceiling !== null && r.ceiling >= k),
          0,
        );
        const label =
          n +
          " of " +
          results.length +
          " cell types at " +
          k +
          " " +
          (k === 1 ? "cell" : "cells");
        return (
          '<button data-minimum="' +
          k +
          '" title="' +
          label +
          '" aria-label="' +
          label +
          '" aria-pressed="' +
          (k === report.minimum) +
          '"><b>' +
          n +
          '</b><svg viewBox="0 0 26 28" aria-hidden="true"><rect width="26" y="' +
          (28 - Math.round((n / results.length) * 28)) +
          '" height="' +
          Math.round((n / results.length) * 28) +
          '"/></svg><span>' +
          k +
          "</span></button>"
        );
      })
      .join("");
  $("export").disabled = false;
  table();
}
function showFilter(value) {
  $("filter").value = value;
  $("search").value = "";
  page = 0;
  table();
  $("filter").focus();
}
on("backTable", () => {
  const el = $("map").querySelector("tbody .active button") || $("search");
  el.focus();
  el.scrollIntoView({ block: "center" });
});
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
  const pin =
    current.pin ||
    { retina: "RGC", simulation: "Bridge", islets: "Mast" }[current.example];
  const ordered = current.example
    ? report.results
        .slice()
        .sort((x, y) => Number(y.name === pin) - Number(x.name === pin))
    : report.results;
  const rows = ordered.filter(
    (r) =>
      r.name.toLowerCase().includes(query) &&
      {
        all: true,
        met: r.meets,
        below: !r.meets,
        flagged:
          r.meets && (r.audit.status !== "supported" || r.audit.redundant),
        issues: r.audit.status !== "supported" || r.audit.redundant,
        fragile: r.audit.criticalCount > 0,
        confounded: r.audit.status === "confounded",
        lost: !r.meets && r.baseline >= report.target,
      }[filter],
  );
  if (sortKey) {
    const value = (r) =>
      sortKey === "model" ? statuses[r.audit.status] : r[sortKey];
    rows.sort((a, b) => {
      const x = value(a),
        y = value(b);
      return direction * (typeof x === "string" ? x.localeCompare(y) : x - y);
    });
  }
  if (page >= rows.length) page = 0;
  const visible = rows.slice(page, page + 40);
  const ids = overview ? [] : report.ids.slice(offset, offset + 30);
  $("view").textContent = overview ? "Show donors" : "Overview";
  $("low").hidden = $("zero").hidden = overview;
  $("map").classList.toggle("compact", !overview && report.ids.length <= 3);
  $("map").classList.toggle("overview", overview);
  if (!visible.some((r) => r.name === selected)) selected = visible[0]?.name;
  const content = visible
    .map((r) => {
      const counts = overview ? null : new Map(r.counts.map((d) => [d.id, d]));
      const cells = overview
        ? '<td><meter aria-label="Retained donor support out of ' +
          r.baseline +
          '" min="0" max="' +
          Math.max(1, r.baseline) +
          '" value="' +
          r.n +
          '"></meter></td>'
        : ids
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
        '</button><small class="rowModel ' +
        (r.audit.status === "supported" && !r.audit.redundant
          ? "met"
          : "below") +
        '">' +
        statuses[r.audit.status] +
        (r.audit.redundant ? " *" : "") +
        '</small></th><td class="' +
        (r.meets ? "met" : "below") +
        '"><b>' +
        (paired() ? r.n : r.left + " / " + r.right) +
        "</b> " +
        (r.meets ? "✓" : "↓") +
        '</td><td class="' +
        (r.audit.status === "supported" && !r.audit.redundant
          ? "met"
          : "below") +
        '">' +
        statuses[r.audit.status] +
        (r.audit.redundant ? " *" : "") +
        "</td>" +
        cells +
        "<td>" +
        fmt(r.cells) +
        "</td></tr>"
      );
    })
    .join("");
  function header(key, label) {
    const active = key === sortKey;
    return (
      '<th scope="col" aria-sort="' +
      (active ? (direction === 1 ? "ascending" : "descending") : "none") +
      '"><button data-sort="' +
      key +
      '">' +
      label +
      (active ? (direction === 1 ? " ↑" : " ↓") : "") +
      "</button></th>"
    );
  }
  $("map").innerHTML = visible.length
    ? "<thead><tr>" +
      header("name", "Cell type") +
      header("n", paired() ? "Pairs" : "A / B") +
      header("model", "Model") +
      (overview
        ? '<th scope="col">Retained donors</th>'
        : ids.map((id) => '<th scope="col">' + esc(id) + "</th>").join("")) +
      header("cells", "Cells") +
      "</tr></thead><tbody>" +
      content +
      "</tbody>"
    : "";
  for (const button of $("map").querySelectorAll("[data-sort]"))
    button.onclick = () => {
      const k = button.dataset.sort;
      direction =
        k === sortKey ? -direction : ["n", "cells"].includes(k) ? -1 : 1;
      sortKey = k;
      page = 0;
      table();
      $("map")
        .querySelector('[data-sort="' + k + '"]')
        .focus({ preventScroll: true });
    };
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
          $("detail").scrollIntoView({ block: "start" });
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
  if (!overview && offset) move("Previous donors", () => (offset -= 30));
  if (!overview && offset + 30 < report.ids.length)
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
    ...new Set([1, 5, 10, 20, 50, 100, minimum, r.ceiling].filter(Boolean)),
  ].sort((a, b) => a - b);
  const bars = levels
    .map((k) => {
      const { n, audit } = current.evaluate.inspect(r.name, k, target);
      const good = audit.status === "supported" && !audit.redundant;
      return (
        '<button class="strip ' +
        (k === minimum ? "current" : "") +
        '" type="button" aria-pressed="' +
        (k === minimum) +
        '" data-minimum="' +
        k +
        '"><span>≥ ' +
        fmt(k) +
        '</span><meter aria-label="Donor support" min="0" max="' +
        Math.max(1, r.baseline) +
        '" value="' +
        n +
        '"></meter><b>' +
        n +
        '</b><span class="' +
        (good ? "met" : "below") +
        '">' +
        statuses[audit.status] +
        (audit.redundant ? " *" : "") +
        "</span></button>"
      );
    })
    .join("");
  const lost = r.counts.filter(
    (d) => d.x && d.y && Math.min(d.x, d.y) < minimum,
  );
  const reasons =
    paired() && lost.length
      ? '<div class="exclusions"><h3>Excluded pairs</h3>' +
        lost
          .slice(0, 5)
          .map((d) => {
            const missed = [];
            if (d.x < minimum)
              missed.push(esc(report.a) + " (" + fmt(d.x) + ")");
            if (d.y < minimum)
              missed.push(esc(report.b) + " (" + fmt(d.y) + ")");
            return (
              "<div><b>" +
              esc(d.id) +
              "</b><span>" +
              missed.join(", ") +
              "</span></div>"
            );
          })
          .join("") +
        (lost.length > 5
          ? "<p>+" + (lost.length - 5) + " more in the donor CSV</p>"
          : "") +
        "</div>"
      : "";
  const boundary =
    r.ceiling === null
      ? "At 1 cell, support is still below target."
      : "Highest cutoff for " +
        target +
        " " +
        unit() +
        "<b>" +
        fmt(r.ceiling) +
        (r.ceiling === 1 ? " cell" : " cells") +
        "</b>";
  const label = paired() ? "Pairs" : "Smaller group";
  box.innerHTML =
    '<div class="detailHeading"><h2>' +
    esc(r.name) +
    "</h2><span>" +
    fmt(r.cells) +
    " cells</span></div>" +
    '<div class="support"><strong class="' +
    (r.meets ? "met" : "below") +
    '">' +
    r.n +
    " / " +
    target +
    "</strong><div>" +
    label +
    " / target<small>" +
    esc(report.a) +
    " " +
    r.left +
    " · " +
    esc(report.b) +
    " " +
    r.right +
    "</small></div></div>" +
    (report.mapping.batch ? auditPanel(r) : "") +
    reasons +
    '<div class="sensitivity"><h3>Cutoff sensitivity</h3><div class="axes"><span>Min. cells</span><span>' +
    label +
    "</span><span>Model</span></div>" +
    bars +
    '<p class="limit">' +
    boundary +
    "</p></div>" +
    (!report.mapping.batch ? auditPanel(r) : "");
}
for (const container of ["detail", "trends"])
  on(container, (event) => {
    const button = event.target.closest("[data-minimum]");
    if (!button || !button.dataset.minimum) return;
    const value = button.dataset.minimum;
    $("minimum").value = value;
    $("minimum").dispatchEvent(new Event("input"));
    $(container)
      .querySelector('[data-minimum="' + value + '"]')
      ?.focus({ preventScroll: true });
  });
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
    batch: guess(/^(batch|batchid|sequencingbatch|chemistry)$/),
    count: guess(/^(cells|ncells|cellcount|numberofcells)$/),
  };
  for (const id of ["donor", "condition", "type", "count", "id", "batch"])
    select(
      id,
      h,
      m[id],
      id === "batch"
        ? "Skip batch check"
        : id === "type"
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
  $("filename").textContent = draft.name;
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
    try {
      const text = await file.slice(0, 524288).text();
      if ($("importer").open && $("file").files[0] === file)
        attempt(() => {
          draft = { name: file.name, text, file };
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
async function* fileChunks(file, active) {
  for (let i = 0; i < file.size; i += 1048576) {
    if (draft !== active || !$("importer").open)
      throw Error("Import cancelled.");
    yield new Uint8Array(await file.slice(i, i + 1048576).arrayBuffer());
  }
}
on("review", async () => {
  const active = draft;
  $("error").textContent = "";
  const review = $("review");
  const inputs = [...$("columns").querySelectorAll("select,button")];
  try {
    if (!$("unit").value) throw Error("Choose what each row represents.");
    if ($("unit").value === "counts" && !$("count").value)
      throw Error("Choose the column containing cell counts.");
    const mapping = {};
    for (const id of [
      "donor",
      "condition",
      "type",
      "batch",
      $("unit").value === "counts" ? "count" : "id",
    ])
      if ($(id).value) mapping[id] = $(id).value;
    inputs.forEach((el) => (el.disabled = true));
    const input = active.file
      ? await core.readStream(
          fileChunks(active.file, active),
          mapping,
          (bytes) => {
            if (draft === active)
              review.textContent =
                "Reading " + Math.floor((bytes / active.file.size) * 100) + "%";
          },
        )
      : core.read(active.text, mapping);
    if (draft !== active || !$("importer").open) return;
    active.input = input;
    comparison();
  } catch (error) {
    if (draft === active) $("error").textContent = error.message;
  } finally {
    inputs.forEach((el) => (el.disabled = false));
    review.textContent = "Review conditions";
  }
});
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
on("view", () => {
  offset = 0;
  overview = !overview;
  table();
});
on("reset", example);
on("retinaDemo", example);
on("isletsDemo", () => demo("islets"));
on("batchDemo", () => demo("simulation"));
on("bloodDemo", blood);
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
      report = calculate(current.evaluate);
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
    (report.mapping.batch
      ? "We included " +
        report.mapping.batch +
        " as an additive categorical batch term. "
      : "We did not adjust for batch. ") +
    "We checked whether condition increased model rank" +
    (paired() ? " after blocking by donor" : "") +
    " and evaluated whether removing individual donors would change estimability. " +
    results.filter((r) => r.audit.status === "confounded").length +
    " types were confounded and " +
    results.filter((r) => r.audit.criticalCount > 0).length +
    " depended on at least one essential donor. We did not assess power.";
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
on("roster", () => save("decisions.csv", core.roster(report), "text/csv"));
on("figure", () =>
  save("coverage.svg", coverageFigure(report), "image/svg+xml"),
);
on("sweep", () => {
  const levels = [...new Set([1, 5, 10, 20, 50, 100, report.minimum])].sort(
    (a, b) => a - b,
  );
  const chunks = levels.map((minimum, i) => {
    const text = core.csv(current.evaluate({ minimum, target: report.target }));
    return i ? text.slice(text.indexOf("\r\n") + 2) : text;
  });
  save("sensitivity.csv", chunks.join(""), "text/csv");
});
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
if (location.hash === "#blood") blood();
else if (location.hash === "#benchmark") demo("islets", true);
else if (location.hash === "#batch") demo("simulation");
else if (location.hash === "#islets") demo("islets");
else example();
