import type { ColumnMeta, Dataset } from "@/lib/data/types";
import { fold } from "@/lib/text";
import { DAY_MS, isContinuous, isoDay, periodRange } from "./dates";
import { findColumn, isBinned } from "./resolve";
import type { ChartType, Dimension, Filter, Grain, Metric, Plan } from "./schema";

export const TABLE = "data";

/** How the horizontal axis behaves. */
export type AxisKind = "time" | "cycle" | "bin" | "number" | "category";

export interface Axis {
  kind: AxisKind;
  grain: Grain | null;
  /** Bin width when kind is "bin". */
  step: number | null;
}

export interface CompiledPlan {
  sql: string;
  axis: Axis | null;
  seriesAxis: Axis | null;
  chart: ChartType;
}

/** Most lines that can share a chart and still be told apart. */
export const MAX_SERIES = 6;
const MAX_HEAT_COLUMNS = 24;
const MAX_TIME_POINTS = 4000;
const TARGET_BINS = 18;

/**
 * The two functions every name and value passes through on its way into SQL. Column names come from
 * the file and values from the question, so neither can be trusted.
 */
export function quoteName(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

export function quoteText(value: string): string {
  // NUL would end the statement early in the engine's C strings.
  return `'${value.replaceAll("\0", "").replaceAll("'", "''")}'`;
}

function number(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError("Not a finite number");
  return String(value);
}

export function metricSql(metric: Metric): string {
  if (metric.agg === "count" || metric.column === null) return "count(*)::DOUBLE";
  const column = quoteName(metric.column);
  return metric.agg === "distinct" ? `count(DISTINCT ${column})::DOUBLE` : `${metric.agg}(${column})::DOUBLE`;
}

/** 1, 2 or 5 times a power of ten, so bin edges are round numbers. */
export function binStep(min: number, max: number, integer: boolean): number {
  const raw = (max - min) / TARGET_BINS;
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  const step = (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
  return integer ? Math.max(1, Math.round(step)) : step;
}

export function axisFor(dimension: Dimension, column: ColumnMeta): Axis {
  if (column.kind === "date") {
    return { kind: isContinuous(dimension.grain) ? "time" : "cycle", grain: dimension.grain, step: null };
  }
  if (isBinned(column)) {
    return { kind: "bin", grain: null, step: binStep(column.min ?? 0, column.max ?? 0, column.integer) };
  }
  return { kind: column.kind === "number" ? "number" : "category", grain: null, step: null };
}

function keySql(dimension: Dimension, column: ColumnMeta, axis: Axis): string {
  const name = quoteName(column.name);
  switch (axis.kind) {
    case "time":
      return `epoch_ms(date_trunc('${axis.grain}', ${name})::TIMESTAMP)::DOUBLE`;
    case "cycle":
      return axis.grain === "hour" ? `hour(${name})::DOUBLE` : `isodow(${name})::DOUBLE`;
    case "bin":
      return `(floor(${name} / ${number(axis.step ?? 1)}) * ${number(axis.step ?? 1)})::DOUBLE`;
    case "number":
      return `${name}::DOUBLE`;
    case "category":
      return `${name}::VARCHAR`;
  }
}

export function filterSql(filter: Filter, columns: readonly ColumnMeta[], anchor: number | null): string {
  const column = findColumn(columns, filter.column);
  const name = quoteName(column.name);
  switch (filter.type) {
    case "values": {
      const present = filter.values.filter((value) => value !== null);
      const wantsNull = present.length < filter.values.length;
      const literal = (value: string) => (column.kind === "number" ? number(Number(value)) : quoteText(value));
      const target = column.kind === "number" ? name : `${name}::VARCHAR`;
      const parts: string[] = [];
      if (present.length === 1) parts.push(`${target} = ${literal(present[0] as string)}`);
      if (present.length > 1) parts.push(`${target} IN (${present.map((value) => literal(value)).join(", ")})`);
      if (wantsNull) parts.push(`${name} IS NULL`);
      const matches = parts.length > 1 ? `(${parts.join(" OR ")})` : (parts[0] ?? "true");
      // IS NOT TRUE keeps rows where the cell is empty: "everything except Ankara" includes them.
      return filter.exclude ? `(${matches}) IS NOT TRUE` : matches;
    }
    case "contains":
      // strip_accents leaves the dotless ı alone, so it is mapped by hand to match fold().
      return `contains(translate(lower(strip_accents(${name})), 'ı', 'i'), ${quoteText(fold(filter.text))})`;
    case "range": {
      const parts: string[] = [];
      if (filter.min !== null) parts.push(`${name} ${filter.exclusive ? ">" : ">="} ${number(filter.min)}`);
      if (filter.max !== null) parts.push(`${name} ${filter.exclusive ? "<" : "<="} ${number(filter.max)}`);
      return parts.join(" AND ");
    }
    case "dates": {
      const parts: string[] = [];
      if (filter.from !== null) parts.push(`${name} >= DATE '${filter.from}'`);
      if (filter.to !== null) parts.push(`${name} < DATE '${isoDay(Date.parse(`${filter.to}T00:00:00Z`) + DAY_MS)}'`);
      return parts.join(" AND ");
    }
    case "period": {
      const { from, to } = periodRange(anchor ?? 0, filter);
      return `${name} >= DATE '${isoDay(from)}' AND ${name} < DATE '${isoDay(to)}'`;
    }
    case "datepart": {
      const part = { year: "year", month: "month", weekday: "isodow", hour: "hour" }[filter.part];
      return `${part}(${name}) IN (${filter.values.map(number).join(", ")})`;
    }
  }
}

function pickChart(plan: Plan, axis: Axis | null, seriesAxis: Axis | null): ChartType {
  if (!axis) return "number";
  const requested = plan.chart;
  if (requested === "table") return "table";
  if (seriesAxis) {
    // Lines need a timeline and a series short enough to name; everything else crosses two groupings.
    const canLine = axis.kind === "time" && seriesAxis.kind === "category";
    if (requested === "heatmap") return "heatmap";
    return canLine ? "line" : "heatmap";
  }
  if (requested === "bar" || requested === "column") return requested;
  if (requested === "line") return axis.kind === "category" ? "bar" : "line";
  if (axis.kind === "time") return "line";
  return axis.kind === "category" ? "bar" : "column";
}

/** Turns a resolved plan into one query that returns (k, s, v, n, total, groups). */
export function compilePlan(
  plan: Plan,
  dataset: Pick<Dataset, "columns" | "anchor">,
  extraFilters: readonly Filter[] = [],
): CompiledPlan {
  const { columns, anchor } = dataset;
  const dimensionColumn = plan.dimension && findColumn(columns, plan.dimension.column);
  const seriesColumn = plan.series && findColumn(columns, plan.series.column);
  const axis = plan.dimension && dimensionColumn ? axisFor(plan.dimension, dimensionColumn) : null;
  const seriesAxis = plan.series && seriesColumn ? axisFor(plan.series, seriesColumn) : null;
  const chart = pickChart(plan, axis, seriesAxis);

  const conditions = [...plan.filters, ...extraFilters].map((filter) => filterSql(filter, columns, anchor));
  const metric = metricSql(plan.metric);
  const where = (extra: string[] = []) => {
    const all = [...conditions, ...extra];
    return all.length > 0 ? `\nWHERE ${all.join("\n  AND ")}` : "";
  };

  if (!plan.dimension || !dimensionColumn || !axis) {
    return { sql: `SELECT ${metric} AS v, count(*)::DOUBLE AS n\nFROM ${TABLE}${where()}`, axis: null, seriesAxis: null, chart };
  }

  const key = keySql(plan.dimension, dimensionColumn, axis);
  // An empty cell can be a category of its own, but it has no place on a timeline or a number axis.
  const ordered = axis.kind !== "category";
  const notNull = ordered ? [`${quoteName(dimensionColumn.name)} IS NOT NULL`] : [];
  const direction = plan.sort === "asc" ? "ASC" : "DESC";

  if (!plan.series || !seriesColumn || !seriesAxis) {
    const value =
      plan.transform === "share"
        ? "100 * v / nullif(sum(v) OVER (), 0)"
        : plan.transform === "cumulative"
          ? "sum(v) OVER (ORDER BY k)"
          : plan.transform === "change"
            ? "100 * (v / nullif(lag(v) OVER (ORDER BY k), 0) - 1)"
            : "v";
    const order = ordered || plan.sort === "natural" ? "k" : `v ${direction} NULLS LAST, k`;
    return {
      sql: `WITH grouped AS (
  SELECT ${key} AS k, ${metric} AS v, count(*)::DOUBLE AS n
  FROM ${TABLE}${where(notNull).replaceAll("\n", "\n  ")}
  GROUP BY 1
)
SELECT k, ${value} AS v, n, sum(v) OVER () AS total, count(*) OVER ()::DOUBLE AS groups
FROM grouped
ORDER BY ${order}
LIMIT ${ordered ? MAX_TIME_POINTS : plan.limit}`,
      axis,
      seriesAxis: null,
      chart,
    };
  }

  const seriesKey = keySql(plan.series, seriesColumn, seriesAxis);
  const seriesOrdered = seriesAxis.kind !== "category";
  const seriesNotNull = seriesOrdered ? [`${quoteName(seriesColumn.name)} IS NOT NULL`] : [];
  const seriesLimit = chart === "line" ? MAX_SERIES : MAX_HEAT_COLUMNS;
  const guards = [...notNull, ...seriesNotNull];
  const value =
    plan.transform === "share"
      ? "100 * v / nullif(sum(v) OVER (PARTITION BY k), 0)"
      : plan.transform === "cumulative"
        ? "sum(v) OVER (PARTITION BY s ORDER BY k)"
        : plan.transform === "change"
          ? "100 * (v / nullif(lag(v) OVER (PARTITION BY s ORDER BY k), 0) - 1)"
          : "v";
  // Groups are ranked by the metric over the whole group, not by their best single cell.
  const ranked = (expression: string, isOrdered: boolean, limit: number) =>
    `  SELECT ${expression} AS key, row_number() OVER (ORDER BY ${isOrdered ? expression : `${metric} ${direction} NULLS LAST, ${expression}`}) AS rank
  FROM ${TABLE}${where(guards).replaceAll("\n", "\n  ")}
  GROUP BY 1
  QUALIFY rank <= ${limit}`;
  return {
    sql: `WITH rows_shown AS (
${ranked(key, ordered, ordered ? MAX_TIME_POINTS : plan.limit)}
), series_shown AS (
${ranked(seriesKey, seriesOrdered, seriesLimit)}
), grouped AS (
  SELECT ${key} AS k, ${seriesKey} AS s, ${metric} AS v, count(*)::DOUBLE AS n
  FROM ${TABLE}${where(guards).replaceAll("\n", "\n  ")}
  GROUP BY 1, 2
), computed AS (
  SELECT k, s, ${value} AS v, n, sum(v) OVER () AS total FROM grouped
)
SELECT k, s, v, n, total,
  (SELECT count(DISTINCT s) FROM grouped)::DOUBLE AS groups
FROM computed
JOIN rows_shown ON k IS NOT DISTINCT FROM rows_shown.key
JOIN series_shown ON s IS NOT DISTINCT FROM series_shown.key
ORDER BY rows_shown.rank, series_shown.rank`,
    axis,
    seriesAxis,
    chart,
  };
}
