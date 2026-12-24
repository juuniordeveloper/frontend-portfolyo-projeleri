import type { ColumnMeta, Dataset } from "./data/types";
import type { Messages } from "./i18n";
import { DAY_MS } from "./plan/dates";
import { defaultAggregation, mainMeasure } from "./plan/parse";
import { emptyPlan, type Metric, type Plan } from "./plan/schema";

export interface Suggestion {
  question: string;
  plan: Plan;
}

const isGroup = (column: ColumnMeta) => column.role === "dimension" && column.distinct >= 2 && column.distinct <= 60;

/** The groupings a person would try first: more than a yes/no, but short enough to take in at a glance. */
function rankGroups(columns: readonly ColumnMeta[]): ColumnMeta[] {
  const score = (column: ColumnMeta) => (column.distinct >= 4 && column.distinct <= 20 ? 0 : column.distinct < 4 ? 1 : 2);
  return columns.filter(isGroup).sort((a, b) => score(a) - score(b));
}

/**
 * Questions that make sense for this file, best first. The opening board shows the first four and the
 * rest are offered next to the question box.
 */
export function suggest(dataset: Dataset, t: Messages): Suggestion[] {
  const { columns } = dataset;
  const groups = rankGroups(columns);
  const measures = columns.filter((column) => column.role === "measure");
  const main = mainMeasure(columns);
  const time = columns.find((column) => column.role === "time" && column.max !== null && column.min !== null) ?? null;
  // The last one: outcomes such as a duration or a score tend to come after the things that explain them.
  const average = measures.findLast((column) => defaultAggregation(column) === "avg") ?? null;

  const metric: Metric = main ? { agg: "sum", column: main.name } : { agg: "count", column: null };
  const name = main ? main.name : t.describe.count.toLocaleLowerCase(t.locale);
  const plan = (changes: Partial<Plan>): Plan => ({ ...emptyPlan(), metric, ...changes });
  const by = (column: ColumnMeta) => ({ column: column.name, grain: null });
  const list: (Suggestion | null | undefined | false)[] = [];

  if (time) {
    const days = ((time.max ?? 0) - (time.min ?? 0)) / DAY_MS;
    const [grain, question] =
      days <= 62 ? (["day", t.suggest.trendDays(name)] as const) : days <= 365 * 6 ? (["month", t.suggest.trend(name)] as const) : (["year", t.suggest.trendYears(name)] as const);
    list.push({ question, plan: plan({ dimension: { column: time.name, grain } }) });
  }
  const [first, second, third] = groups;
  if (first) list.push({ question: t.suggest.top(name, first.name), plan: plan({ dimension: by(first) }) });
  if (time?.hasTime) {
    list.push({
      question: t.suggest.rhythm,
      plan: { ...emptyPlan(), dimension: { column: time.name, grain: "weekday" }, series: { column: time.name, grain: "hour" } },
    });
  }
  if (average && (second ?? first)) {
    const group = (second ?? first) as ColumnMeta;
    list.push({ question: t.suggest.averageBy(average.name, group.name), plan: plan({ metric: { agg: "avg", column: average.name }, dimension: by(group) }) });
  }
  if (time && second && second.distinct <= 6) {
    list.push({ question: t.suggest.seriesTrend(name, second.name), plan: plan({ dimension: { column: time.name, grain: "month" }, series: by(second) }) });
  }
  if (second) list.push({ question: t.suggest.top(name, second.name), plan: plan({ dimension: by(second) }) });
  if (time && first) {
    const lastMonth = { type: "period", column: time.name, unit: "month", mode: "calendar", n: -1 } as const;
    list.push({ question: t.suggest.lastMonth(name, first.name), plan: plan({ dimension: by(first), filters: [lastMonth] }) });
  }
  if (measures.length >= 2 && average) {
    const effect = measures.find((column) => column !== average);
    if (effect) {
      list.push({
        question: t.suggest.relation(average.name, effect.name),
        plan: plan({ metric: { agg: defaultAggregation(effect), column: effect.name }, dimension: by(average) }),
      });
    }
  }
  if (third) list.push({ question: t.suggest.share(name, third.name), plan: plan({ dimension: by(third), transform: "share" }) });
  if (main) list.push({ question: t.suggest.distribution(main.name), plan: { ...emptyPlan(), dimension: by(main) } });
  if (main) list.push({ question: t.suggest.total(main.name), plan: plan({}) });
  list.push({ question: t.suggest.count, plan: emptyPlan() });

  const seen = new Set<string>();
  return list.filter((entry): entry is Suggestion => {
    if (!entry || seen.has(entry.question)) return false;
    seen.add(entry.question);
    return true;
  }).map((entry) => ({ ...entry, question: capital(entry.question, t) }));
}

const capital = (text: string, t: Messages) => text.charAt(0).toLocaleUpperCase(t.locale) + text.slice(1);

/** The plainest question about one column, for people who start from the list of columns. */
export function suggestFor(column: ColumnMeta, dataset: Dataset, t: Messages): Suggestion {
  const main = mainMeasure(dataset.columns);
  const metric: Metric = main && main !== column ? { agg: "sum", column: main.name } : { agg: "count", column: null };
  const name = main && main !== column ? main.name : t.describe.count.toLocaleLowerCase(t.locale);
  switch (column.role) {
    case "measure":
      return { question: t.suggest.distribution(column.name), plan: { ...emptyPlan(), dimension: { column: column.name, grain: null } } };
    case "id":
      return { question: t.describe.distinctOf(column.name), plan: { ...emptyPlan(), metric: { agg: "distinct", column: column.name } } };
    default:
      return { question: capital(t.suggest.top(name, column.name), t), plan: { ...emptyPlan(), metric, dimension: { column: column.name, grain: null } } };
  }
}
