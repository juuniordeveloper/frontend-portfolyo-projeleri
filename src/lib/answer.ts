import type { Engine } from "./data/engine";
import type { Dataset, Unit } from "./data/types";
import { compilePlan, type Axis } from "./plan/compile";
import { addUnits, isContinuous, startOf } from "./plan/dates";
import { findColumn, isAdditive, resolvePlan } from "./plan/resolve";
import type { ChartType, Filter, Plan } from "./plan/schema";

export type Key = string | number | null;

export interface Point {
  k: Key;
  s: Key;
  v: number | null;
  /** Rows behind this value. */
  n: number;
}

/** Everything needed to draw and describe a result, with no link back to the file it came from. */
export interface Answer {
  plan: Plan;
  /** Filters applied to the whole board, on top of the plan's own. */
  boardFilters: Filter[];
  chart: ChartType;
  axis: Axis | null;
  seriesAxis: Axis | null;
  unit: Unit | null;
  points: Point[];
  /** Sum over every group, including the ones cut off by the limit. Only for sums and counts. */
  total: number | null;
  /** How many groups there are before the limit. */
  groups: number;
  /** The last period has not finished yet, so its value will still grow. */
  partial: boolean;
  anchor: number | null;
  sql: string;
  ms: number;
}

export type AnswerSource = "local" | "claude" | "suggested" | "edited";

/** A board filter does not apply to a chart grouped by the same column; that chart highlights it instead. */
export function boardFiltersFor(plan: Plan, filters: readonly Filter[]): Filter[] {
  return filters.filter(
    (filter) => !(filter.type === "values" && (plan.dimension?.column === filter.column || plan.series?.column === filter.column)),
  );
}

export async function runPlan(engine: Engine, dataset: Dataset, rawPlan: Plan, boardFilters: readonly Filter[] = []): Promise<Answer> {
  const plan = resolvePlan(rawPlan, dataset);
  const applied = boardFiltersFor(plan, boardFilters);
  const compiled = compilePlan(plan, dataset, applied);
  const started = performance.now();
  const rows = await engine.query(compiled.sql);
  const ms = performance.now() - started;

  const points: Point[] = rows.map((row) => ({
    k: (row.k ?? null) as Key,
    s: (row.s ?? null) as Key,
    v: typeof row.v === "number" && Number.isFinite(row.v) ? row.v : null,
    n: Number(row.n ?? 0),
  }));
  const additive = isAdditive(plan.metric);
  const grain = plan.dimension?.grain ?? null;
  const filled =
    compiled.axis?.kind === "time" && isContinuous(grain)
      ? fillGaps(points, grain, additive && plan.transform === "none")
      : points;

  const metricColumn = plan.metric.column === null ? null : findColumn(dataset.columns, plan.metric.column);
  const last = filled.at(-1);
  return {
    plan,
    boardFilters: applied,
    chart: compiled.chart,
    axis: compiled.axis,
    seriesAxis: compiled.seriesAxis,
    unit: plan.transform === "share" || plan.transform === "change" ? "percent" : plan.metric.agg === "distinct" ? null : (metricColumn?.unit ?? null),
    points: filled,
    total: additive && typeof rows[0]?.total === "number" ? rows[0].total : null,
    groups: Number(rows[0]?.groups ?? 0),
    partial:
      compiled.axis?.kind === "time" &&
      isContinuous(grain) &&
      dataset.anchor !== null &&
      typeof last?.k === "number" &&
      addUnits(last.k, grain, 1) > dataset.anchor,
    anchor: dataset.anchor,
    sql: compiled.sql,
    ms,
  };
}

const MAX_FILLED = 4000;

/** Adds the periods that have no rows. A month without sales is a zero, but it has no average. */
export function fillGaps(points: readonly Point[], grain: Parameters<typeof startOf>[1], zero: boolean): Point[] {
  const first = points[0]?.k;
  const last = points.at(-1)?.k;
  if (typeof first !== "number" || typeof last !== "number") return [...points];
  const series = [...new Set(points.map((point) => point.s))];
  const byKey = new Map(points.map((point) => [`${point.k}\u0000${point.s}`, point]));
  const filled: Point[] = [];
  for (let k = first; k <= last && filled.length < MAX_FILLED; k = addUnits(k, grain, 1)) {
    for (const s of series) filled.push(byKey.get(`${k}\u0000${s}`) ?? { k, s, v: zero ? 0 : null, n: 0 });
  }
  return filled;
}
