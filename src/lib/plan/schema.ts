import { z } from "zod";

/**
 * A plan is the only thing a question can turn into. The local parser and Claude both produce one,
 * and only `compile.ts` turns it into SQL, so no free-form SQL from either ever reaches the engine.
 */
export const AGGREGATIONS = ["count", "sum", "avg", "median", "min", "max", "distinct"] as const;
export const GRAINS = ["year", "quarter", "month", "week", "day", "weekday", "hour"] as const;
export const PERIOD_UNITS = ["day", "week", "month", "quarter", "year"] as const;
export const DATE_PARTS = ["year", "month", "weekday", "hour"] as const;
export const TRANSFORMS = ["none", "share", "change", "cumulative"] as const;
export const CHARTS = ["auto", "number", "bar", "column", "line", "heatmap", "table"] as const;
export const SORTS = ["desc", "asc", "natural"] as const;

export type Aggregation = (typeof AGGREGATIONS)[number];
export type Grain = (typeof GRAINS)[number];
export type PeriodUnit = (typeof PERIOD_UNITS)[number];
export type DatePart = (typeof DATE_PARTS)[number];

const columnName = z.string().min(1).max(300);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  // Rejects dates that do not exist, such as 31 February.
  .refine((value) => {
    const ms = Date.parse(`${value}T00:00:00Z`);
    return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(value);
  });
const finite = z.number().refine(Number.isFinite);

export const metricSchema = z.object({
  agg: z.enum(AGGREGATIONS),
  /** null only for "count", which counts rows. */
  column: columnName.nullable(),
});

export const dimensionSchema = z.object({
  column: columnName,
  /** Date columns only. null lets the compiler pick one from the date range. */
  grain: z.enum(GRAINS).nullable(),
});

export const filterSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("values"),
    column: columnName,
    exclude: z.boolean(),
    /** null matches empty cells. */
    values: z.array(z.string().max(500).nullable()).min(1).max(50),
  }),
  z.object({ type: z.literal("contains"), column: columnName, text: z.string().min(1).max(200) }),
  z.object({
    type: z.literal("range"),
    column: columnName,
    min: finite.nullable(),
    max: finite.nullable(),
    /** true: strictly above min / strictly below max. */
    exclusive: z.boolean(),
  }),
  /** Both ends included. */
  z.object({ type: z.literal("dates"), column: columnName, from: isoDate.nullable(), to: isoDate.nullable() }),
  z.object({
    type: z.literal("period"),
    column: columnName,
    unit: z.enum(PERIOD_UNITS),
    /** calendar: n = 0 is this month, -1 last month. rolling: the last n months up to the anchor. */
    mode: z.enum(["calendar", "rolling"]),
    n: z.number().int().min(-1000).max(1000),
  }),
  z.object({
    type: z.literal("datepart"),
    column: columnName,
    part: z.enum(DATE_PARTS),
    /** Months 1-12, weekdays 1 (Monday) - 7 (Sunday), hours 0-23. */
    values: z.array(z.number().int().min(0).max(9999)).min(1).max(50),
  }),
]);

export const planSchema = z.object({
  metric: metricSchema,
  dimension: dimensionSchema.nullable(),
  series: dimensionSchema.nullable(),
  filters: z.array(filterSchema).max(12),
  transform: z.enum(TRANSFORMS),
  sort: z.enum(SORTS),
  limit: z.number().int().min(1).max(100),
  chart: z.enum(CHARTS),
});

export type Metric = z.infer<typeof metricSchema>;
export type Dimension = z.infer<typeof dimensionSchema>;
export type Filter = z.infer<typeof filterSchema>;
export type Plan = z.infer<typeof planSchema>;
export type ChartType = Exclude<Plan["chart"], "auto">;

export const DEFAULT_LIMIT = 10;

export function emptyPlan(): Plan {
  return {
    metric: { agg: "count", column: null },
    dimension: null,
    series: null,
    filters: [],
    transform: "none",
    sort: "desc",
    limit: DEFAULT_LIMIT,
    chart: "auto",
  };
}
