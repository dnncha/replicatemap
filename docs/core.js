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
    const keys = ["donor", "condition", "type", "count", "id", "batch"];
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
      if (row.length !== h.length)
        throw Error(
          "Data row " +
            rows +
            " has " +
            row.length +
            " fields. Expected " +
            h.length +
            ".",
        );
      const d = row[indices[0]],
        c = row[indices[1]],
        t = row[indices[2]] ?? "All cells",
        id = row[indices[4]],
        batch = row[indices[5]];
      for (const field of [d, c, t, id, batch]) {
        if (
          field !== undefined &&
          (/^(?:|na|n\/a|null|nan|none|<na>)$/i.test(field) ||
            /[\r\n\t]/.test(field))
        )
          throw Error(
            "Missing or invalid label on data row " +
              rows +
              ". Resolve blanks and missing values before counting.",
          );
      }
      if (id !== undefined) {
        if (ids.has(id))
          throw Error(
            "Repeated cell ID on data row " +
              rows +
              ". Use globally unique IDs or check for duplicates.",
          );
        ids.add(id);
      }
      const cells =
        indices[3] < 0
          ? 1
          : integer(row[indices[3]], "Cell count on data row " + rows, 0);
      total += cells;
      check(
        Number.isSafeInteger(total),
        "Total exceeds the supported integer range.",
      );
      conditions.add(c);
      if (!types.has(t)) types.set(t, new Map());
      check(
        types.size <= 3000 && conditions.size <= 500,
        "Too many cell types or conditions. Check the column mapping.",
      );
      const donors = types.get(t);
      if (!donors.has(d)) donors.set(d, new Map());
      const values = donors.get(d);
      if (!cells) continue;
      const prev = values.get(c);
      if (!prev) values.set(c, { cells, batch });
      else if (prev.batch !== batch)
        throw Error(
          "Data row " +
            rows +
            " combines batches within a donor, condition and cell type. This model needs one batch per profile. Use a multi-library model or omit batch for coverage only.",
        );
      else prev.cells += cells;
    }
    check(
      conditions.size >= 2,
      "Choose a column with at least two conditions.",
    );
    return { mapping, rows, total, types, conditions: [...conditions].sort() };
  }
  function auditPairs(counts, minimum) {
    const edges = [];
    const nodes = new Map();
    function vertex(batch) {
      if (!nodes.has(batch))
        nodes.set(batch, {
          links: [],
          depth: -1,
          level: 0,
          crossings: 0,
          sum: 0,
        });
      return nodes.get(batch);
    }
    for (const d of counts) {
      const x = d.x >= minimum,
        y = d.y >= minimum;
      if (!x || !y) continue;
      const u = vertex(d.batchA);
      const v = vertex(d.batchB);
      const edge = { id: d.id, u, v, weight: 1 };
      u.links.push(edge);
      v.links.push(edge);
      edges.push(edge);
    }
    let forest = 0,
      energy = 0,
      violations = 0,
      only;
    const order = [];
    for (const root of nodes.values()) {
      if (root.depth >= 0) continue;
      root.depth = 0;
      const stack = [root];
      order.push(root);
      while (stack.length) {
        const u = stack[stack.length - 1];
        const e = u.links.pop();
        if (!e) {
          stack.pop();
          continue;
        }
        if (e.visited) continue;
        e.visited = true;
        const v = e.u === u ? e.v : e.u;
        const step = e.u === u ? e.weight : -e.weight;
        if (v.depth < 0) {
          forest++;
          v.parent = u;
          v.edge = e;
          v.depth = u.depth + 1;
          v.level = u.level + step;
          order.push(v);
          stack.push(v);
        } else {
          const defect = u.level + step - v.level;
          if (defect) {
            violations++;
            only = e.id;
          }
          energy += defect * defect;
          u.crossings++;
          v.crossings--;
          u.sum += defect;
          v.sum -= defect;
        }
      }
    }
    const estimable = energy !== 0;
    const critical = violations === 1 ? [only] : [];
    if (estimable) {
      for (let i = order.length - 1; i >= 0; i--) {
        const v = order[i];
        if (!v.parent) continue;
        if (
          v.crossings > 0 &&
          BigInt(v.crossings) * BigInt(energy) === BigInt(v.sum) ** 2n
        )
          critical.push(v.edge.id);
        v.parent.sum += v.sum;
        v.parent.crossings += v.crossings;
      }
    }
    const profiles = edges.length * 2;
    const rank = edges.length + forest + Number(estimable);
    const batchLevels = nodes.size;
    const redundant = Math.max(0, batchLevels - 1 - forest);
    const both = edges.length > 0;
    return verdict(
      profiles,
      rank,
      estimable,
      batchLevels,
      redundant,
      both,
      critical,
    );
  }
  function verdict(
    profiles,
    rank,
    estimable,
    batchLevels,
    redundant,
    both,
    critical,
  ) {
    const residualDf = profiles - rank;
    const status = !both
      ? "missing"
      : !estimable
        ? "confounded"
        : !residualDf
          ? "saturated"
          : critical.length
            ? "fragile"
            : "supported";
    return {
      status,
      estimable,
      profiles,
      rank,
      residualDf,
      batchLevels,
      redundant,
      criticalCount: critical.length,
      critical: critical.sort(),
    };
  }
  function qualifying(values, minimum) {
    let lo = 0,
      hi = values.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (values[mid] >= minimum) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function independentIndex(counts) {
    const groups = new Map();
    for (const d of counts) {
      const group = d.x ? d.batchA : d.batchB;
      if (!groups.has(group)) groups.set(group, [{ sizes: [] }, { sizes: [] }]);
      const side = groups.get(group)[d.x ? 0 : 1];
      const value = d.x || d.y;
      if (!side.sizes.length || value > side.best) {
        side.best = value;
        side.id = d.id;
      }
      side.sizes.push(value);
    }
    for (const group of groups.values())
      for (const side of group) side.sizes.sort((x, y) => y - x);
    return [...groups.values()];
  }
  function independentAudit(index, minimum, left, right, adjusted) {
    let levels = 0,
      shared = 0,
      association = 0,
      first,
      second;
    for (const [a, b] of index) {
      const x = qualifying(a.sizes, minimum),
        y = qualifying(b.sizes, minimum);
      if (!x && !y) continue;
      levels++;
      association += (x * right - y * left) ** 2 / (x + y);
      if (x && y) {
        shared++;
        first = x === 1 ? a.id : null;
        second = y === 1 ? b.id : null;
      }
    }
    const critical = shared === 1 ? [first, second].filter(Boolean) : [];
    const result = verdict(
      left + right,
      levels + Number(shared > 0),
      shared > 0,
      adjusted ? levels : 0,
      0,
      left > 0 && right > 0,
      critical,
    );
    result.cramersV =
      adjusted && levels > 1 && left && right
        ? Math.min(1, Math.sqrt(association / (left * right * (left + right))))
        : null;
    return result;
  }
  function indexType({ name, counts }, paired, adjusted) {
    const sorted = (values) => values.filter(Boolean).sort((a, b) => b - a);
    const left = sorted(counts.map((d) => d.x));
    const right = sorted(counts.map((d) => d.y));
    const support = paired
      ? sorted(counts.map((d) => Math.min(d.x, d.y)))
      : left.slice(0, right.length).map((x, i) => Math.min(x, right[i]));
    const index = paired ? null : independentIndex(counts);
    const cells = counts.reduce((sum, d) => sum + d.x + d.y, 0);
    const best =
      paired && !adjusted && support.length
        ? counts.find((d) => Math.min(d.x, d.y) === support[0]).id
        : null;
    function at(minimum, target) {
      const a = qualifying(left, minimum),
        b = qualifying(right, minimum);
      const n = paired ? qualifying(support, minimum) : Math.min(a, b);
      const audit = !paired
        ? independentAudit(index, minimum, a, b, adjusted)
        : adjusted
          ? auditPairs(counts, minimum)
          : verdict(
              n * 2,
              n + Number(n > 0),
              n > 0,
              0,
              0,
              n > 0,
              n === 1 ? [best] : [],
            );
      return {
        name,
        cells,
        left: a,
        right: b,
        n,
        baseline: support.length,
        ceiling: support[target - 1] ?? null,
        meets: n >= target,
        audit,
        counts,
      };
    }
    return { name, cells, at };
  }
  function compare(input, config) {
    return prepare(input, config)(config);
  }
  function prepare(input, { a, b, design }) {
    check(
      input.conditions.includes(a) && input.conditions.includes(b) && a !== b,
      "Select two different conditions from the table.",
    );
    check(
      ["paired", "independent"].includes(design),
      "Choose paired or independent donors.",
    );
    const paired = design === "paired",
      groups = new Map(),
      items = [];
    let cells = 0;
    for (const [name, donors] of input.types) {
      const counts = [];
      for (const [id, v] of donors) {
        const x = v.get(a)?.cells || 0,
          y = v.get(b)?.cells || 0;
        if (!x && !y) continue;
        const seen = (groups.get(id) || 0) | (x ? 1 : 0) | (y ? 2 : 0);
        groups.set(id, seen);
        cells += x + y;
        counts.push({
          id,
          x,
          y,
          ...(input.mapping.batch
            ? { batchA: v.get(a)?.batch, batchB: v.get(b)?.batch }
            : {}),
        });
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
    const types = items
      .map((item) => indexType(item, paired, !!input.mapping.batch))
      .sort((x, y) => y.cells - x.cells || (x.name < y.name ? -1 : 1));
    function evaluate({ minimum = 10, target = 3 } = {}) {
      minimum = integer(minimum, "Minimum cells");
      target = integer(target, "Donor target", 2);
      const results = types.map((t) => t.at(minimum, target));
      return {
        version: "1.2.0",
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
    const byName = new Map(types.map((t) => [t.name, t]));
    evaluate.inspect = (name, minimum, target) =>
      byName
        .get(name)
        .at(
          integer(minimum, "Minimum cells"),
          integer(target, "Donor target", 2),
        );
    return evaluate;
  }
  function summary(report) {
    const { ids, results, ...rest } = report;
    return {
      ...rest,
      donors: ids.length,
      results: results.map(
        ({ counts, audit: { critical, ...audit }, ...r }) => ({ ...r, audit }),
      ),
    };
  }
  const safe = (value) =>
    '"' +
    String(value ?? "")
      .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
      .replaceAll('"', '""') +
    '"';
  function roster(report) {
    const lines = [
      "cell_type,donor,condition,batch,cells,design,min_cells,decision,essential_donor",
    ];
    const { a, b, design, minimum } = report;
    for (const r of report.results) {
      const ids = new Set(r.audit.critical);
      for (const d of r.counts) {
        for (const [condition, batch, count, other] of [
          [a, d.batchA, d.x, d.y],
          [b, d.batchB, d.y, d.x],
        ]) {
          if (!count) continue;
          const decision =
            count < minimum
              ? "below_cutoff"
              : design === "paired" && other < minimum
                ? "incomplete_pair"
                : "retained";
          lines.push(
            [
              r.name,
              d.id,
              condition,
              batch,
              count,
              design,
              minimum,
              decision,
              ids.has(d.id),
            ]
              .map(safe)
              .join(","),
          );
        }
      }
    }
    return lines.join("\r\n") + "\r\n";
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
          "batch_column",
          "model_status",
          "estimable",
          "profiles",
          "rank",
          "residual_df",
          "batch_levels",
          "redundant_batch_columns",
          "critical_donors",
          "batch_cramers_v",
        ],
        ...report.results.map((r) => [
          a,
          b,
          design,
          minimum,
          target,
          ...keys.map((k) => r[k]),
          report.mapping.batch,
          r.audit.status,
          r.audit.estimable,
          r.audit.profiles,
          r.audit.rank,
          r.audit.residualDf,
          r.audit.batchLevels,
          r.audit.redundant,
          r.audit.criticalCount,
          r.audit.cramersV,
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
  return { prepare, roster, firstRow, headers, read, compare, summary, csv };
})();
if (typeof module !== "undefined") module.exports = ReplicateMap;
