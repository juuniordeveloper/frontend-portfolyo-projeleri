import type { Answer, Key, Point } from "./answer";
import type { Unit } from "./data/types";
import { DAY, formatCount, formatDate, formatNumber } from "./format";
import type { Messages } from "./i18n";
import type { Axis } from "./plan/compile";
import { DAY_MS, periodRange, utc } from "./plan/dates";
import type { Filter, Metric, Plan } from "./plan/schema";

/** Everything the app says about a result, computed from the result. Nothing here is written by a model. */

const MONDAY = utc(2024, 0, 1);

export function weekdayName(day: number, t: Messages, width: "long" | "short" = "long"): string {
  return formatDate(MONDAY + (day - 1) * DAY_MS, t.locale, { weekday: width });
}

export function monthName(month: number, t: Messages): string {
  return formatDate(utc(2024, month - 1), t.locale, { month: "long" });
}

export function hourName(hour: number, t: Messages): string {
  return t.locale.startsWith("tr") ? `${String(hour).padStart(2, "0")}.00` : `${String(hour).padStart(2, "0")}:00`;
}

/** Names one group. `width: short` is for axes, where the unit or year is clear from its neighbours. */
export function keyLabel(key: Key, axis: Axis | null, t: Messages, width: "long" | "short" = "long"): string {
  if (key === null) return t.describe.blank;
  if (typeof key === "string") {
    if (axis?.kind === "category" && key === "true") return t.describe.yes;
    if (axis?.kind === "category" && key === "false") return t.describe.no;
    return key;
  }
  if (axis?.kind === "time") {
    const date = new Date(key);
    switch (axis.grain) {
      case "year":
        return String(date.getUTCFullYear());
      case "quarter":
        return t.describe.quarter(Math.floor(date.getUTCMonth() / 3) + 1, date.getUTCFullYear());
      case "month":
        return formatDate(key, t.locale, { month: width === "long" ? "long" : "short", year: "numeric" });
      case "week": {
        const day = formatDate(key, t.locale, DAY);
        return width === "long" ? t.describe.weekOf(day) : formatDate(key, t.locale, { day: "numeric", month: "short" });
      }
      default:
        return formatDate(key, t.locale, width === "long" ? DAY : { day: "numeric", month: "short" });
    }
  }
  if (axis?.kind === "cycle") return axis.grain === "hour" ? hourName(key, t) : weekdayName(key, t, width);
  if (axis?.kind === "bin" && width === "long") {
    return `${formatNumber(key, t.locale, null)} – ${formatNumber(key + (axis.step ?? 0), t.locale, null)}`;
  }
  return formatNumber(key, t.locale, null, width === "long" ? "full" : "short");
}

export function metricLabel(metric: Metric, transform: Plan["transform"], t: Messages): string {
  const base =
    metric.column === null || metric.agg === "count"
      ? t.describe.count
      : metric.agg === "distinct"
        ? t.describe.distinctOf(metric.column)
        : t.describe.metric(t.describe.aggregations[metric.agg], metric.column);
  return transform === "none" ? base : `${base}, ${t.describe[transform]}`;
}

export function dimensionLabel(dimension: NonNullable<Plan["dimension"]>, t: Messages): string {
  return dimension.grain ? t.describe.grains[dimension.grain] : dimension.column;
}

export function axisTitle(plan: Plan, t: Messages): string {
  const measure = metricLabel(plan.metric, plan.transform, t);
  if (!plan.dimension) return measure;
  const by = [plan.dimension, plan.series].filter((entry) => entry !== null).map((entry) => dimensionLabel(entry, t));
  return t.describe.axis(measure, by.join(", "));
}

const valueText = (value: string | null, t: Messages) =>
  value === null ? t.describe.blank : value === "true" ? t.describe.yes : value === "false" ? t.describe.no : value;

function rangeOfDays(from: number, to: number, t: Messages): string {
  const last = to - DAY_MS;
  const [a, b] = [new Date(from), new Date(last)];
  const wholeMonth = a.getUTCDate() === 1 && to === utc(a.getUTCFullYear(), a.getUTCMonth() + 1);
  if (wholeMonth) return formatDate(from, t.locale, { month: "long", year: "numeric" });
  if (from === utc(a.getUTCFullYear(), 0) && to === utc(a.getUTCFullYear() + 1, 0)) return String(a.getUTCFullYear());
  if (from === last) return formatDate(from, t.locale, DAY);
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  return `${formatDate(from, t.locale, sameYear ? { day: "numeric", month: "short" } : DAY)} – ${formatDate(last, t.locale, DAY)}`;
}

/** Says what a filter keeps, with relative periods spelled out: "Kasım 2026", never just "last month". */
export function filterLabel(filter: Filter, anchor: number | null, t: Messages, unit: Unit | null = null): string {
  const number = (value: number) => formatNumber(value, t.locale, unit);
  switch (filter.type) {
    case "values": {
      const shown = filter.values.slice(0, 3).map((value) => valueText(value, t));
      const text = shown.join(", ") + (filter.values.length > 3 ? ` ${t.describe.andMore(filter.values.length - 3)}` : "");
      return `${filter.column}: ${filter.exclude ? t.describe.except(text) : text}`;
    }
    case "contains":
      return `${filter.column}: ${t.describe.contains(filter.text)}`;
    case "range": {
      const { min, max, exclusive } = filter;
      const text =
        min !== null && max !== null
          ? `${number(min)} – ${number(max)}`
          : min !== null
            ? (exclusive ? t.describe.over : t.describe.atLeast)(number(min))
            : (exclusive ? t.describe.under : t.describe.atMost)(number(max ?? 0));
      return `${filter.column}: ${text}`;
    }
    case "dates": {
      const from = filter.from === null ? null : Date.parse(`${filter.from}T00:00:00Z`);
      const to = filter.to === null ? null : Date.parse(`${filter.to}T00:00:00Z`);
      if (from !== null && to !== null) return rangeOfDays(from, to + DAY_MS, t);
      return from !== null ? t.describe.from(formatDate(from, t.locale, DAY)) : t.describe.until(formatDate(to ?? 0, t.locale, DAY));
    }
    case "period": {
      const { from, to } = periodRange(anchor ?? 0, filter);
      return rangeOfDays(from, to, t);
    }
    case "datepart":
      return filter.values
        .map((value) =>
          filter.part === "month" ? monthName(value, t) : filter.part === "weekday" ? weekdayName(value, t) : filter.part === "hour" ? hourName(value, t) : String(value),
        )
        .slice(0, 7)
        .join(", ");
  }
}

export interface Headline {
  /** The answer itself. */
  lead: string;
  /** One or two sentences of context. */
  rest: string;
}

function extreme(points: readonly Point[], direction: 1 | -1): Point | null {
  let best: Point | null = null;
  for (const point of points) {
    if (point.v === null) continue;
    if (best === null || (point.v - (best.v as number)) * direction > 0) best = point;
  }
  return best;
}

export function headline(answer: Answer, t: Messages): Headline {
  const { plan, points, axis, seriesAxis, unit, total } = answer;
  const show = (value: number | null) => (value === null ? "–" : formatNumber(value, t.locale, unit, "short"));
  const percent = (value: number) => formatNumber(value, t.locale, "percent");
  const matched = points.reduce((sum, point) => sum + point.n, 0);
  const none: Headline = { lead: t.headline.noRows, rest: "" };
  const highest = extreme(points, 1);
  if (!highest || matched === 0) return none;

  if (!axis) return { lead: show(points[0]?.v ?? null), rest: t.headline.fromRows(formatCount(matched, t.locale)) };
  const label = (point: Point) => keyLabel(point.k, axis, t);

  if (seriesAxis && axis.kind === "time") {
    const totals = new Map<Key, { key: Key; value: number; latest: number }>();
    for (const point of points) {
      const entry = totals.get(point.s) ?? { key: point.s, value: 0, latest: 0 };
      entry.value += point.v ?? 0;
      if (point.v !== null) entry.latest = point.v;
      totals.set(point.s, entry);
    }
    // Averages and percentages cannot be added across periods, so those compare the latest value.
    const additive = total !== null && plan.transform === "none";
    const ranked = [...totals.values()].sort((a, b) => (additive ? b.value - a.value : b.latest - a.latest));
    const [first, second] = ranked;
    if (!first) return none;
    const value = (entry: typeof first) => show(additive ? entry.value : entry.latest);
    return {
      lead: t.headline.leads(keyLabel(first.key, seriesAxis, t), value(first)),
      rest: second ? `${t.headline.latest(keyLabel(second.key, seriesAxis, t), value(second))}.` : "",
    };
  }

  if (seriesAxis) return { lead: t.headline.busiest(label(highest), keyLabel(highest.s, seriesAxis, t), show(highest.v)), rest: "" };

  if (axis.kind === "time") {
    // A half-finished month always looks like a drop, so the comparison uses finished periods.
    const finished = answer.partial && points.length > 1 ? points.slice(0, -1) : points;
    const last = finished.at(-1);
    const before = finished.at(-2);
    if (!last) return none;
    const rest: string[] = [];
    if (plan.transform === "none" && last.v !== null && before?.v) {
      const change = 100 * (last.v / before.v - 1);
      rest.push(Math.abs(change) < 0.05 ? t.headline.flat : change > 0 ? t.headline.up(percent(change)) : t.headline.down(percent(-change)));
    }
    if (plan.transform !== "cumulative" && highest !== last) rest.push(t.headline.peak(label(highest), show(highest.v)));
    return { lead: t.headline.latest(label(last), show(last.v)), rest: rest.join(" ") };
  }

  if (axis.kind === "category") {
    const first = points[0] as Point;
    const rest = total && plan.transform === "none" && first.v !== null && plan.sort === "desc" ? t.headline.share(percent((100 * first.v) / total)) : "";
    return { lead: (plan.sort === "asc" ? t.headline.lowest : t.headline.first)(label(first), show(first.v)), rest };
  }

  const lowest = extreme(points, -1);
  return {
    lead: t.headline.highest(label(highest), show(highest.v)),
    rest: lowest && lowest !== highest ? t.headline.trough(label(lowest), show(lowest.v)) : "",
  };
}
