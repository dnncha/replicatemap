"use strict";
const ReplicateMap = (() => {
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  function integer(value, label, min = 1) {
    check(
      /^\d+$/.test(String(value)) &&
        Number.isSafeInteger(+value) &&
        +value >= min,
      label + " must be a whole number ≥ " + min + ".",
    );
    return +value;
  }
  function* records(text) {
    check(
      text.length <= 67108864,
      "Table too large. Aggregate to donor counts first (64 MiB limit).",
    );
    check(!/[\0\uFFFD]/.test(text), "Save your table as UTF-8 text.");
    const sep = text.split(/[\r\n]/, 1)[0].includes("\t") ? "\t" : ",";
    let i = text.charCodeAt(0) === 65279 ? 1 : 0;
    while (i < text.length) {
      if (text[i] === "\r" || text[i] === "\n") {
        i++;
        continue;
      }
      const row = [];
      for (;;) {
        let v = "";
        if (text[i] === '"') {
          i++;
          for (;;) {
            const end = text.indexOf('"', i);
            check(end !== -1, "A quoted field has no closing quote.");
            v += text.slice(i, end);
            i = end + 1;
            if (text[i] !== '"') break;
            v += '"';
            i++;
          }
          check(
            i === text.length || [sep, "\r", "\n"].includes(text[i]),
            "Unexpected text after a closing quote.",
          );
        } else {
          const start = i;
          while (
            i < text.length &&
            text[i] !== sep &&
            text[i] !== "\r" &&
            text[i] !== "\n"
          )
            i++;
          v = text.slice(start, i);
          check(
            !v.includes('"'),
            "Put quotes around a field containing a quote and double any internal quotes.",
          );
        }
        row.push(v.trim());
        if (text[i++] !== sep) break;
      }
      yield row;
    }
  }
  function headers(text) {
    const h = records(text).next().value;
    check(
      h?.length >= 2,
      "Include a header and at least donor and condition columns, separated by commas or tabs.",
    );
    check(
      h.every(Boolean) && new Set(h).size === h.length,
      "Give every column a unique, nonempty heading. Export without row names.",
    );
    return h;
  }
  function read(text, mapping) {
    const h = headers(text);
    const keys = ["donor", "condition", "type", "count", "id"];
    const cols = keys.map((k) => mapping[k] || null);
    check(cols[0] && cols[1], "Choose donor and condition columns.");
    const selected = cols.filter(Boolean);
    check(
      selected.every((c) => h.includes(c)) &&
        new Set(selected).size === selected.length,
      "Choose a different existing column for each field.",
    );
    check(
      !(mapping.id && mapping.count),
      "Use cell IDs only with one row per cell.",
    );
    const indices = cols.map((c) => h.indexOf(c));
    let rows = 0,
      total = 0;
    const types = new Map(),
      conditions = new Set(),
      ids = new Set();
    const source = records(text);
    source.next();
    for (const row of source) {
      rows++;
      check(
        row.length === h.length,
        "Data row " +
          rows +
          " has " +
          row.length +
          " fields. Expected " +
          h.length +
          ".",
      );
      const [d, c, t = "All cells", n = "1", id] = indices.map((j) => row[j]);
      for (const field of [d, c, t, id]) {
        if (field === undefined) continue;
        check(
          !/^(?:|na|n\/a|null|nan|none|<na>)$/i.test(field) &&
            !/[\r\n\t]/.test(field),
          "Missing or invalid label on data row " +
            rows +
            ". Resolve blanks and missing values before counting.",
        );
      }
      if (id !== undefined) {
        check(
          !ids.has(id),
          "Repeated cell ID on data row " +
            rows +
            ". Use globally unique IDs or check for duplicates.",
        );
        ids.add(id);
      }
      const cells = integer(n, "Cell count on data row " + rows, 0);
      total += cells;
      check(
        Number.isSafeInteger(total),
        "Total exceeds the supported integer range.",
      );
      conditions.add(c);
      if (!types.has(t)) types.set(t, new Map());
      const donors = types.get(t);
      if (!donors.has(d)) donors.set(d, new Map());
      const values = donors.get(d);
      values.set(c, (values.get(c) || 0) + cells);
      check(
        types.size <= 3000 && conditions.size <= 500,
        "Too many cell types or conditions. Check the column mapping.",
      );
    }
    check(
      conditions.size >= 2,
      "Choose a column with at least two conditions.",
    );
    return { mapping, rows, total, types, conditions: [...conditions].sort() };
  }
  function compare(input, { a, b, design, minimum = 10, target = 3 }) {
    check(
      input.conditions.includes(a) && input.conditions.includes(b) && a !== b,
      "Select two different conditions from the table.",
    );
    check(
      ["paired", "independent"].includes(design),
      "Choose paired or independent donors.",
    );
    minimum = integer(minimum, "Minimum cells");
    target = integer(target, "Donor target", 2);
    const paired = design === "paired",
      groups = new Map(),
      items = [];
    let cells = 0;
    for (const [name, donors] of input.types) {
      const counts = [];
      for (const [id, v] of donors) {
        const x = v.get(a) || 0,
          y = v.get(b) || 0;
        if (!x && !y) continue;
        const seen = (groups.get(id) || 0) | (x ? 1 : 0) | (y ? 2 : 0);
        groups.set(id, seen);
        cells += x + y;
        counts.push({ id, x, y });
      }
      if (counts.length) items.push({ name, counts });
    }
    check(
      [...groups.values()].some((v) => v & 1) &&
        [...groups.values()].some((v) => v & 2),
      "Each selected condition needs at least one cell.",
    );
    const shared = [...groups.values()].filter((v) => v === 3).length;
    check(
      paired || !shared,
      shared +
        " donor ID(s) occur in both conditions. Check for reused IDs or choose paired donors.",
    );
    check(
      !paired || shared,
      "No donor IDs match between conditions. Check the identifiers or use independent donors.",
    );
    const ids = [...groups.keys()].sort();
    check(
      ids.length * items.length <= 1000000 && ids.length <= 10000,
      "Too many donors or donor × type combinations. Check that donor IDs identify biological units, not individual cells.",
    );
    const results = items
      .map(({ name, counts }) => {
        const sorted = (values) => values.filter(Boolean).sort((x, y) => y - x);
        const left = sorted(counts.map((d) => d.x)),
          right = sorted(counts.map((d) => d.y));
        const support = paired
          ? sorted(counts.map((d) => Math.min(d.x, d.y)))
          : left.slice(0, right.length).map((x, i) => Math.min(x, right[i]));
        const n = support.filter((x) => x >= minimum).length;
        return {
          name,
          cells: counts.reduce((s, d) => s + d.x + d.y, 0),
          left: left.filter((x) => x >= minimum).length,
          right: right.filter((x) => x >= minimum).length,
          n,
          baseline: support.length,
          ceiling: support[target - 1] ?? null,
          meets: n >= target,
          counts,
        };
      })
      .sort((x, y) => y.cells - x.cells || (x.name < y.name ? -1 : 1));
    return {
      version: "1.0.0",
      mapping: input.mapping,
      rows: input.rows,
      total: input.total,
      a,
      b,
      design,
      minimum,
      target,
      cells,
      ids,
      shared,
      results,
    };
  }
  function summary(report) {
    const { ids, results, ...rest } = report;
    return {
      ...rest,
      donors: ids.length,
      results: results.map(({ counts, ...r }) => r),
    };
  }
  function csv(report) {
    const keys = [
      "name",
      "cells",
      "left",
      "right",
      "n",
      "baseline",
      "ceiling",
      "meets",
    ];
    const safe = (value) =>
      '"' +
      String(value ?? "")
        .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
        .replaceAll('"', '""') +
      '"';
    const { a, b, design, minimum, target } = report;
    return (
      [
        [
          "condition_a",
          "condition_b",
          "design",
          "min_cells",
          "target",
          "cell_type",
          "cells",
          "donors_a",
          "donors_b",
          "support",
          "support_at_one_cell",
          "max_min_cells_for_target",
          "meets_target",
        ],
        ...report.results.map((r) => [
          a,
          b,
          design,
          minimum,
          target,
          ...keys.map((k) => r[k]),
        ]),
      ]
        .map((row) => row.map(safe).join(","))
        .join("\r\n") + "\r\n"
    );
  }
  function firstRow(text) {
    const rows = records(text);
    rows.next();
    const row = rows.next().value;
    check(row, "Include at least one data row.");
    return row;
  }
  return { firstRow, headers, read, compare, summary, csv };
})();
if (typeof module !== "undefined") module.exports = ReplicateMap;
