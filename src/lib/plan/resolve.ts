import type { ColumnMeta, Dataset } from "@/lib/data/types";
import { fold } from "@/lib/text";
import { isContinuous, pickGrain } from "./dates";
import { DEFAULT_LIMIT, type Dimension, type Filter, type Metric, type Plan } from "./schema";

export type PlanProblem =
  | { code: "unknownColumn"; column: string }
  | { code: "notNumeric"; column: string }
  | { code: "badFilter"; column: string };

export class PlanError extends Error {
  constructor(readonly problem: PlanProblem) {
    super(problem.code);
    this.name = "PlanError";
  }
}

/** Whole numbers with few distinct values (1-5 stars, floor, quantity) read better as they are than in bins. */
export const MAX_PLAIN_NUMBERS = 32;

export function isAdditive(metric: Metric): boolean {
  return metric.agg === "sum" || metric.agg === "count";
}

export function isBinned(column: ColumnMeta): boolean {
  return column.kind === "number" && !(column.integer && column.distinct <= MAX_PLAIN_NUMBERS);
}

export function findColumn(columns: readonly ColumnMeta[], name: string): ColumnMeta {
  const exact = columns.find((column) => column.name === name);
  if (exact) return exact;
  const folded = fold(name);
  const loose = columns.find((column) => fold(column.name) === folded);
  if (loose) return loose;
  throw new PlanError({ code: "unknownColumn", column: name });
}

function resolveMetric(metric: Metric, columns: readonly ColumnMeta[]): Metric {
  if (metric.agg === "count" || metric.column === null) return { agg: "count", column: null };
  const column = findColumn(columns, metric.column);
  if (metric.agg !== "distinct" && column.kind !== "number") {
    throw new PlanError({ code: "notNumeric", column: column.name });
  }
  return { agg: metric.agg, column: column.name };
}

function resolveDimension(dimension: Dimension | null, columns: readonly ColumnMeta[]): Dimension | null {
  if (!dimension) return null;
  const column = findColumn(columns, dimension.column);
  if (column.kind !== "date") return { column: column.name, grain: null };
  const grain = dimension.grain ?? pickGrain(column.min ?? 0, column.max ?? 0);
  // A date without a time of day has no hours to group by.
  return { column: column.name, grain: grain === "hour" && !column.hasTime ? "day" : grain };
}

/** Matches "istanbul" to the "İstanbul" that is actually in the column. Unknown values stay as written. */
function resolveValue(value: string | null, column: ColumnMeta): string | null {
  if (value === null || column.values.some((entry) => entry.value === value)) return value;
  const folded = fold(value);
  return column.values.find((entry) => fold(entry.value) === folded)?.value ?? value;
}

const TRUE_WORDS = new Set(["true", "evet", "yes", "var", "1"]);

function resolveFilter(filter: Filter, columns: readonly ColumnMeta[]): Filter {
  const column = findColumn(columns, filter.column);
  const bad = () => new PlanError({ code: "badFilter", column: column.name });
  switch (filter.type) {
    case "values": {
      if (column.kind === "date") throw bad();
      const values = filter.values.map((value) => {
        if (value === null) return null;
        if (column.kind === "boolean") return String(TRUE_WORDS.has(fold(value)));
        if (column.kind === "number") {
          const number = Number(value);
          if (value.trim() === "" || !Number.isFinite(number)) throw bad();
          return String(number);
        }
        return resolveValue(value, column);
      });
      return { ...filter, column: column.name, values: [...new Set(values)] };
    }
    case "contains":
      if (column.kind !== "text") throw bad();
      return { ...filter, column: column.name };
    case "range":
      if (column.kind !== "number" || (filter.min === null && filter.max === null)) throw bad();
      return { ...filter, column: column.name };
    case "dates":
      if (column.kind !== "date" || (filter.from === null && filter.to === null)) throw bad();
      return { ...filter, column: column.name };
    case "period":
    case "datepart":
      if (column.kind !== "date") throw bad();
      return { ...filter, column: column.name };
  }
}

/**
 * Checks a plan against the real columns and settles everything left open, so the compiler never
 * has to guess. Throws PlanError when the plan names something that is not there.
 */
export function resolvePlan(plan: Plan, dataset: Pick<Dataset, "columns">): Plan {
  const { columns } = dataset;
  const metric = resolveMetric(plan.metric, columns);
  let dimension = resolveDimension(plan.dimension, columns);
  let series = resolveDimension(plan.series, columns);
  if (!dimension && series) [dimension, series] = [series, null];
  if (dimension && series && dimension.column === series.column && dimension.grain === series.grain) series = null;

  const continuous = dimension !== null && isContinuous(dimension.grain);
  let transform = plan.transform;
  if (transform === "share" && (!isAdditive(metric) || !dimension)) transform = "none";
  if (transform === "cumulative" && (!isAdditive(metric) || !continuous)) transform = "none";
  if (transform === "change" && !continuous) transform = "none";

  return {
    metric,
    dimension,
    series,
    filters: plan.filters.map((filter) => resolveFilter(filter, columns)),
    transform,
    sort: plan.sort,
    limit: Math.min(100, Math.max(1, Math.round(plan.limit) || DEFAULT_LIMIT)),
    chart: plan.chart,
  };
}
