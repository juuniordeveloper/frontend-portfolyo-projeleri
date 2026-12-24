import { beforeAll, describe, expect, it } from "vitest";
import { boardFiltersFor, fillGaps, runPlan } from "@/lib/answer";
import type { Engine } from "@/lib/data/engine";
import { importFile } from "@/lib/data/import";
import type { Dataset } from "@/lib/data/types";
import { quoteName, quoteText } from "@/lib/plan/compile";
import { DAY_MS, isoWeekday, startOf } from "@/lib/plan/dates";
import { PlanError } from "@/lib/plan/resolve";
import { emptyPlan, type Filter, type Plan } from "@/lib/plan/schema";
import { createTestEngine } from "../engine";

/** Results are checked against the same calculation done in plain JavaScript on the raw rows. */
interface Sale {
  date: number;
  city: string;
  channel: string;
  amount: number | null;
  score: number;
}
const CITIES = ["İstanbul", "Ankara", "O'Neill's", 'Say "hi"', ""];
const CHANNELS = ["Web", "Mobil", "Mağaza"];
const today = Date.UTC(2026, 11, 24);

const sales: Sale[] = Array.from({ length: 1200 }, (_, i) => ({
  date: Date.UTC(2025, 5, 1) + ((i * 7919) % 560) * DAY_MS + ((i * 13) % 24) * 3_600_000,
  city: CITIES[(i * 3 + Math.floor(i / 7)) % 5] as string,
  channel: CHANNELS[(i * 7) % 3] as string,
  amount: i % 97 === 0 ? null : ((i * 37) % 5000) / 4,
  score: (i * 11) % 5 + 1,
}));

let engine: Engine;
let dataset: Dataset;
beforeAll(async () => {
  engine = await createTestEngine();
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const csv = ["date,city,channel,amount,score"]
    .concat(sales.map((s) => [new Date(s.date).toISOString().slice(0, 19), cell(s.city), s.channel, s.amount ?? "", s.score].join(",")))
    .join("\n");
  dataset = await importFile(engine, new File([csv], "sales.csv"), { today, nameFor: String, readSheet: () => Promise.reject(new Error()) });
});

const plan = (changes: Partial<Plan>): Plan => ({ ...emptyPlan(), limit: 100, ...changes });
const run = (changes: Partial<Plan>, filters: Filter[] = []) => runPlan(engine, dataset, plan(changes), filters);
const sum = (rows: Sale[]) => rows.reduce((total, s) => total + (s.amount ?? 0), 0);
function groupBy<K>(rows: Sale[], key: (s: Sale) => K): Map<K, Sale[]> {
  const groups = new Map<K, Sale[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
}
const amountBy = { metric: { agg: "sum", column: "amount" } } as const;

describe("single numbers", () => {
  it.each([
    ["count", null, sales.length],
    ["sum", "amount", sum(sales)],
    ["avg", "amount", sum(sales) / sales.filter((s) => s.amount !== null).length],
    ["max", "amount", Math.max(...sales.map((s) => s.amount ?? 0))],
    ["distinct", "city", 4],
  ] as const)("%s", async (agg, column, expected) => {
    const answer = await run({ metric: { agg, column } });
    expect(answer.chart).toBe("number");
    expect(answer.points[0]?.v).toBeCloseTo(expected, 6);
  });
});

describe("groupings", () => {
  it("ranks categories, keeps empty cells and reports the total", async () => {
    const answer = await run({ ...amountBy, dimension: { column: "city", grain: null } });
    const expected = [...groupBy(sales, (s) => s.city || null)].map(([k, rows]) => [k, sum(rows)] as const).sort((a, b) => b[1] - a[1]);
    expect(answer.points.map((p) => p.k)).toEqual(expected.map(([k]) => k));
    answer.points.forEach((point, i) => expect(point.v).toBeCloseTo(expected[i]?.[1] ?? NaN, 6));
    expect(answer.total).toBeCloseTo(sum(sales), 6);
  });

  it("keeps the total and group count when the limit cuts the list", async () => {
    const answer = await run({ ...amountBy, dimension: { column: "city", grain: null }, limit: 2 });
    expect(answer.points).toHaveLength(2);
    expect(answer.groups).toBe(5);
    expect(answer.total).toBeCloseTo(sum(sales), 6);
  });

  it.each(["month", "week", "quarter", "year", "day"] as const)("groups by %s", async (grain) => {
    const answer = await run({ ...amountBy, dimension: { column: "date", grain } });
    const expected = groupBy(sales, (s) => startOf(s.date, grain));
    const nonEmpty = answer.points.filter((point) => point.n > 0);
    expect(nonEmpty).toHaveLength(expected.size);
    for (const point of nonEmpty) expect(point.v).toBeCloseTo(sum(expected.get(point.k as number) ?? []), 6);
    expect(answer.chart).toBe("line");
  });

  it("groups by weekday and hour in calendar order", async () => {
    const weekdays = await run({ dimension: { column: "date", grain: "weekday" } });
    expect(weekdays.points.map((p) => p.k)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const expected = groupBy(sales, (s) => isoWeekday(s.date));
    for (const point of weekdays.points) expect(point.v).toBe(expected.get(point.k as number)?.length);
    expect((await run({ dimension: { column: "date", grain: "hour" } })).points).toHaveLength(24);
  });

  it("puts continuous numbers in bins that cover every row", async () => {
    const answer = await run({ dimension: { column: "amount", grain: null } });
    expect(answer.axis?.kind).toBe("bin");
    expect(answer.points.reduce((total, p) => total + (p.v ?? 0), 0)).toBe(sales.filter((s) => s.amount !== null).length);
    const step = answer.axis?.step ?? 0;
    for (const point of answer.points) {
      const from = point.k as number;
      expect(point.n).toBe(sales.filter((s) => s.amount !== null && s.amount >= from && s.amount < from + step).length);
    }
  });

  it("leaves small whole numbers unbinned", async () => {
    expect((await run({ dimension: { column: "score", grain: null } })).points.map((p) => p.k)).toEqual([1, 2, 3, 4, 5]);
  });

  it("crosses two groupings", async () => {
    const lines = await run({ ...amountBy, dimension: { column: "date", grain: "quarter" }, series: { column: "channel", grain: null } });
    expect(lines.chart).toBe("line");
    for (const point of lines.points.filter((p) => p.n > 0)) {
      expect(point.v).toBeCloseTo(sum(sales.filter((s) => startOf(s.date, "quarter") === point.k && s.channel === point.s)), 6);
    }
    const heat = await run({ dimension: { column: "city", grain: null }, series: { column: "channel", grain: null } });
    expect(heat.chart).toBe("heatmap");
    expect(heat.points.reduce((total, p) => total + p.n, 0)).toBe(sales.length);
  });
});

describe("transforms", () => {
  it("share adds up to 100", async () => {
    const answer = await run({ ...amountBy, dimension: { column: "city", grain: null }, transform: "share" });
    expect(answer.points.reduce((total, p) => total + (p.v ?? 0), 0)).toBeCloseTo(100, 6);
    expect(answer.unit).toBe("percent");
  });
  it("cumulative ends at the total", async () => {
    const answer = await run({ ...amountBy, dimension: { column: "date", grain: "month" }, transform: "cumulative" });
    expect(answer.points.at(-1)?.v).toBeCloseTo(sum(sales), 6);
  });
  it("change compares with the period before", async () => {
    const plain = await run({ ...amountBy, dimension: { column: "date", grain: "month" } });
    const change = await run({ ...amountBy, dimension: { column: "date", grain: "month" }, transform: "change" });
    expect(change.points[0]?.v).toBeNull();
    const [a, b] = [plain.points[0]?.v ?? 0, plain.points[1]?.v ?? 0];
    expect(change.points[1]?.v).toBeCloseTo(100 * (b / a - 1), 6);
  });
  it("ignores a transform that makes no sense", async () => {
    expect((await run({ metric: { agg: "avg", column: "amount" }, dimension: { column: "city", grain: null }, transform: "share" })).plan.transform).toBe("none");
  });
});

describe("filters", () => {
  const count = async (filter: Filter) => (await run({ filters: [filter] })).points[0]?.v;
  const cases: [string, Filter, (s: Sale) => boolean][] = [
    ["a value", { type: "values", column: "city", exclude: false, values: ["İstanbul"] }, (s) => s.city === "İstanbul"],
    ["a value typed without Turkish letters", { type: "values", column: "city", exclude: false, values: ["istanbul"] }, (s) => s.city === "İstanbul"],
    ["quotes", { type: "values", column: "city", exclude: false, values: ["O'Neill's", 'Say "hi"'] }, (s) => s.city.startsWith("O") || s.city.startsWith("S")],
    ["empty cells", { type: "values", column: "city", exclude: false, values: [null] }, (s) => s.city === ""],
    ["everything but a value, empty cells included", { type: "values", column: "city", exclude: true, values: ["Ankara"] }, (s) => s.city !== "Ankara"],
    ["a range", { type: "range", column: "amount", min: 100, max: 500, exclusive: false }, (s) => s.amount !== null && s.amount >= 100 && s.amount <= 500],
    ["a strict range", { type: "range", column: "amount", min: 100, max: null, exclusive: true }, (s) => s.amount !== null && s.amount > 100],
    ["a number as value", { type: "values", column: "score", exclude: false, values: ["3"] }, (s) => s.score === 3],
    ["dates, last day included", { type: "dates", column: "date", from: "2026-01-01", to: "2026-01-31" }, (s) => s.date >= Date.UTC(2026, 0, 1) && s.date < Date.UTC(2026, 1, 1)],
    ["weekends", { type: "datepart", column: "date", part: "weekday", values: [6, 7] }, (s) => isoWeekday(s.date) > 5],
    ["text", { type: "contains", column: "city", text: "ISTAN" }, (s) => s.city === "İstanbul"],
  ];
  it.each(cases)("%s", async (_, filter, test) => {
    const expected = sales.filter(test).length;
    expect(expected).toBeGreaterThan(0);
    expect(await count(filter)).toBe(expected);
  });
  it("last month is the calendar month before the anchor", async () => {
    const anchorMonth = startOf(dataset.anchor ?? 0, "month");
    const from = startOf(anchorMonth - DAY_MS, "month");
    expect(await count({ type: "period", column: "date", unit: "month", mode: "calendar", n: -1 })).toBe(sales.filter((s) => s.date >= from && s.date < anchorMonth).length);
  });
  it("the last 30 days include the anchor day", async () => {
    const to = (dataset.anchor ?? 0) + DAY_MS;
    expect(await count({ type: "period", column: "date", unit: "day", mode: "rolling", n: 30 })).toBe(sales.filter((s) => s.date >= to - 30 * DAY_MS && s.date < to).length);
  });
  it("a board filter skips the chart grouped by the same column", async () => {
    const filter: Filter = { type: "values", column: "city", exclude: false, values: ["Ankara"] };
    const byCity = await run({ dimension: { column: "city", grain: null } }, [filter]);
    expect(byCity.points.length).toBe(5);
    const byChannel = await run({ dimension: { column: "channel", grain: null } }, [filter]);
    expect(byChannel.total).toBe(sales.filter((s) => s.city === "Ankara").length);
    expect(boardFiltersFor(plan({}), [filter])).toHaveLength(1);
  });
});

describe("hostile and broken plans", () => {
  it("cannot break out of a string or a name", async () => {
    const attack = "x'; DROP TABLE data; --";
    expect(quoteText(attack)).toBe("'x''; DROP TABLE data; --'");
    expect(quoteName('a"b')).toBe('"a""b"');
    expect((await run({ filters: [{ type: "values", column: "city", exclude: false, values: [attack, "a\\' OR 1=1", "a\0b"] }] })).points[0]?.v).toBe(0);
    expect((await run({})).points[0]?.v).toBe(sales.length);
  });
  it.each([
    [{ metric: { agg: "sum", column: "nope" } }, "unknownColumn"],
    [{ metric: { agg: "sum", column: "city" } }, "notNumeric"],
    [{ dimension: { column: "city; DROP TABLE data", grain: null } }, "unknownColumn"],
    [{ filters: [{ type: "range", column: "city", min: 1, max: null, exclusive: false }] }, "badFilter"],
    [{ filters: [{ type: "values", column: "amount", exclude: false, values: ["1 OR 1=1"] }] }, "badFilter"],
    [{ filters: [{ type: "period", column: "amount", unit: "month", mode: "calendar", n: 0 }] }, "badFilter"],
  ] as [Partial<Plan>, string][])("rejects %j", async (changes, code) => {
    const error = await run(changes).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(PlanError);
    expect((error as PlanError).problem.code).toBe(code);
  });
});

describe("gaps in a timeline", () => {
  const points = [
    { k: Date.UTC(2026, 0, 1), s: null, v: 5, n: 1 },
    { k: Date.UTC(2026, 3, 1), s: null, v: 7, n: 1 },
  ];
  it("fills sums with zero and averages with nothing", () => {
    expect(fillGaps(points, "month", true).map((p) => p.v)).toEqual([5, 0, 0, 7]);
    expect(fillGaps(points, "month", false).map((p) => p.v)).toEqual([5, null, null, 7]);
  });
});

