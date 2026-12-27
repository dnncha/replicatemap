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
  function* records(text, delimiter) {
    check(
      text.length <= 67108864,
      "Table too large. Aggregate to donor counts first (64 MiB limit).",
    );
    check(!/[\0\uFFFD]/.test(text), "Save your table as UTF-8 text.");
    const sep =
      delimiter ?? (text.split(/[\r\n]/, 1)[0].includes("\t") ? "\t" : ",");
    let i = !delimiter && text.charCodeAt(0) === 65279 ? 1 : 0;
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
  function collector(h, mapping) {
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
      conditions = new Map(),
      names = new Map(),
      ids = new Set();
    function add(row) {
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
      if (!conditions.has(c)) conditions.set(c, conditions.size);
      if (!types.has(t)) types.set(t, new Map());
      check(
        types.size <= 3000 && conditions.size <= 500,
        "Too many cell types or conditions. Check the column mapping.",
      );
      const donors = types.get(t);
      if (!cells) return;
      let profile = donors.get(d);
      if (!profile) {
        if (!names.has(d)) names.set(d, names.size);
        profile = {
          id: d,
          uid: names.get(d),
          values: [],
          batches: batch === undefined ? null : [],
        };
        donors.set(d, profile);
      }
      const code = conditions.get(c),
        prev = profile.values[code];
      if (!prev) {
        profile.values[code] = cells;
        if (profile.batches) profile.batches[code] = batch;
      } else if (profile.batches && profile.batches[code] !== batch)
        throw Error(
          "Data row " +
            rows +
            " combines batches within a donor, condition and cell type. This model needs one batch per profile. Use a multi-library model or omit batch for coverage only.",
        );
      else profile.values[code] += cells;
    }
    function finish() {
      check(
        conditions.size >= 2,
        "Choose a column with at least two conditions.",
      );
      return {
        mapping,
        rows,
        total,
        types,
        donors: names.size,
        columns: conditions,
        conditions: [...conditions.keys()].sort(),
      };
    }
    return { add, finish };
  }
  function read(text, mapping) {
    const table = collector(headers(text), mapping);
    const source = records(text);
    source.next();
    for (const row of source) table.add(row);
    return table.finish();
  }
  async function readStream(source, mapping, progress) {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let table,
      delimiter,
      buffer = "",
      bytes = 0,
      quoted = false;
    function consume(part) {
      if (!part || (!table && /^[\r\n]*$/.test(part))) return;
      const first = !table;
      if (first) {
        table = collector(headers(part), mapping);
        delimiter = part.split(/[\r\n]/, 1)[0].includes("\t") ? "\t" : ",";
      }
      const rows = records(part, delimiter);
      if (first) rows.next();
      for (const row of rows) table.add(row);
    }
    for await (const chunk of source) {
      bytes += chunk.byteLength;
      const text = decoder.decode(chunk, { stream: true });
      const boundary = /["\r\n]/g;
      let end = 0;
      for (let match; (match = boundary.exec(text)); ) {
        if (match[0] === '"') quoted = !quoted;
        else if (!quoted) end = boundary.lastIndex;
      }
      if (end) {
        consume(buffer + text.slice(0, end));
        buffer = text.slice(end);
      } else buffer += text;
      check(
        buffer.length <= 67108864,
        "Row exceeds 64 MiB. Check quotation marks.",
      );
      progress?.(bytes);
    }
    consume(buffer + decoder.decode());
    check(table, "The table is empty.");
    return table.finish();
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
      critical: critical.length > 1 ? critical.sort() : critical,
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
  function sorted(values) {
    const n = values.length;
    if (n <= 48) {
      for (let i = 1; i < n; i++) {
        const v = values[i];
        let j = i;
        while (j > 0 && values[j - 1] < v) {
          values[j] = values[j - 1];
          j--;
        }
        values[j] = v;
      }
      return values;
    }
    let peak = 0;
    for (let i = 0; i < n; i++) if (values[i] > peak) peak = values[i];
    if (peak > n * 4) return Float64Array.from(values).sort().reverse();
    const histogram = new Uint32Array(peak + 1);
    for (let i = 0; i < n; i++) histogram[values[i]]++;
    let out = 0;
    for (let i = peak; i > 0; i--)
      for (let j = histogram[i]; j > 0; j--) values[out++] = i;
    return values;
  }
  function sides() {
    return [
      { sizes: [], best: 0, id: null },
      { sizes: [], best: 0, id: null },
    ];
  }
  function include(side, value, id) {
    if (value > side.best) {
      side.best = value;
      side.id = id;
    }
    side.sizes.push(value);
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
    const critical = [];
    if (shared === 1) {
      if (first) critical.push(first);
      if (second) critical.push(second);
    }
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
    const all = sides(),
      levels = adjusted && !paired ? new Map() : null;
    let cells = 0,
      best = null,
      peak = 0;
    const minima = [];
    for (let i = 0; i < counts.length; i++) {
      const d = counts[i],
        x = d.x,
        y = d.y;
      cells += x + y;
      if (x) include(all[0], x, d.id);
      if (y) include(all[1], y, d.id);
      if (paired && x && y) {
        const n = Math.min(x, y);
        minima.push(n);
        if (n > peak) {
          best = d.id;
          peak = n;
        }
      } else if (levels) {
        const k = x ? d.batchA : d.batchB;
        let group = levels.get(k);
        if (!group) {
          group = sides();
          levels.set(k, group);
        }
        include(group[x ? 0 : 1], x || y, d.id);
      }
    }
    const left = (all[0].sizes = sorted(all[0].sizes));
    const right = (all[1].sizes = sorted(all[1].sizes));
    const support = paired ? sorted(minima) : null;
    const baseline = paired
      ? support.length
      : Math.min(left.length, right.length);
    const index = levels ? [...levels.values()] : [all];
    if (levels)
      for (const group of index)
        for (const side of group) side.sizes = sorted(side.sizes);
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
        baseline,
        ceiling:
          target > baseline
            ? null
            : paired
              ? support[target - 1]
              : Math.min(left[target - 1], right[target - 1]),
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
      items = [],
      flags = new Uint8Array(input.donors),
      ids = [];
    let cells = 0,
      shared = 0,
      present = 0;
    const adjusted = !!input.mapping.batch,
      ca = input.columns.get(a),
      cb = input.columns.get(b);
    for (const [name, donors] of input.types) {
      const counts = [];
      for (const row of donors.values()) {
        const x = row.values[ca] || 0,
          y = row.values[cb] || 0;
        if (!x && !y) continue;
        const id = row.id,
          uid = row.uid,
          prev = flags[uid],
          mask = prev | (x ? 1 : 0) | (y ? 2 : 0);
        if (!prev) ids.push(id);
        if (mask === 3 && prev !== 3) shared++;
        flags[uid] = mask;
        present |= mask;
        cells += x + y;
        counts.push(
          adjusted
            ? { id, x, y, batchA: row.batches[ca], batchB: row.batches[cb] }
            : { id, x, y },
        );
      }
      if (counts.length) items.push({ name, counts });
    }
    check(present === 3, "Each selected condition needs at least one cell.");
    check(
      paired || !shared,
      shared +
        " donor ID(s) occur in both conditions. Check for reused IDs or choose paired donors.",
    );
    check(
      !paired || shared,
      "No donor IDs match between conditions. Check the identifiers or use independent donors.",
    );
    ids.sort();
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
        version: "1.3.0",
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
  return {
    readStream,
    prepare,
    roster,
    firstRow,
    headers,
    read,
    compare,
    summary,
    csv,
  };
})();
if (typeof module !== "undefined") module.exports = ReplicateMap;
