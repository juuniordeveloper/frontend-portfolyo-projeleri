import { beforeAll, describe, expect, it } from "vitest";
import { runPlan } from "@/lib/answer";
import type { Engine } from "@/lib/data/engine";
import { importFile } from "@/lib/data/import";
import { loadSample } from "@/lib/data/samples";
import type { Dataset } from "@/lib/data/types";
import { axisTitle, filterLabel, headline, keyLabel } from "@/lib/describe";
import { formatNumber } from "@/lib/format";
import { messages, type Language } from "@/lib/i18n";
import { parseQuestion } from "@/lib/plan/parse";
import { resolvePlan } from "@/lib/plan/resolve";
import { emptyPlan, type Plan } from "@/lib/plan/schema";
import { suggest, suggestFor } from "@/lib/suggest";
import { createTestEngine } from "../engine";

const { tr, en } = messages;
const today = Date.UTC(2026, 11, 24);
const spaces = (text: string) => text.replace(/\s/g, " ");

describe("numbers", () => {
  it.each([
    [48_234_567, "TRY", "short", "₺48,2 Mn", "₺48.2m"],
    [503_123_456, null, "short", "503 Mn", "503m"],
    [145_300, null, "short", "145 bin", "145k"],
    [17_710, null, "short", "17.710", "17,710"],
    [1234.5, "TRY", "full", "₺1.234,50", "₺1,234.50"],
    [1234.5, null, "full", "1.234,5", "1,234.5"],
    [28.44, "percent", "full", "%28,4", "28.4%"],
    [0, null, "short", "0", "0"],
    [-2_500_000, "USD", "short", "-$2,5 Mn", "-$2.5m"],
  ] as const)("%s %s %s", (value, unit, precision, turkish, english) => {
    expect(spaces(formatNumber(value, tr.locale, unit, precision))).toBe(turkish);
    expect(spaces(formatNumber(value, en.locale, unit, precision)).toLowerCase()).toBe(english.toLowerCase());
  });
});

describe("filters in words", () => {
  const label = (filter: Plan["filters"][number]) => spaces(filterLabel(filter, today, tr));
  it("spells out relative periods", () => {
    const period = (unit: "month" | "year" | "day", mode: "calendar" | "rolling", n: number) => label({ type: "period", column: "t", unit, mode, n });
    expect(period("month", "calendar", -1)).toBe("Kasım 2026");
    expect(period("year", "calendar", 0)).toBe("2026");
    expect(period("day", "calendar", -1)).toBe("23 Ara 2026");
    expect(period("day", "rolling", 30)).toMatch(/^2[45] Kas – 2[34] Ara 2026$/);
  });
  it("names dates, values and ranges", () => {
    expect(label({ type: "dates", column: "t", from: "2025-01-01", to: "2025-12-31" })).toBe("2025");
    expect(label({ type: "dates", column: "t", from: "2025-12-28", to: "2026-01-03" })).toBe("28 Ara 2025 – 3 Oca 2026");
    expect(label({ type: "values", column: "Şehir", exclude: true, values: ["Ankara", null] })).toBe("Şehir: Ankara, (boş) hariç");
    expect(label({ type: "range", column: "Tutar", min: 500, max: null, exclusive: true })).toBe("Tutar: 500 üstü");
    expect(label({ type: "datepart", column: "t", part: "weekday", values: [6, 7] })).toBe("Cumartesi, Pazar");
  });
});

describe("answers in words", () => {
  let engine: Engine;
  let dataset: Dataset;
  beforeAll(async () => {
    engine = await createTestEngine();
    const csv = `Tarih;Şehir;Açık;Tutar
10.09.2026;İstanbul;evet;100
10.10.2026;İstanbul;hayır;200
10.11.2026;Ankara;evet;150
02.12.2026;Ankara;evet;30`;
    dataset = await importFile(engine, new File([csv], "a.csv"), { today, nameFor: String, readSheet: () => Promise.reject(new Error()) });
  });
  const say = async (changes: Partial<Plan>, t = tr) => {
    const answer = await runPlan(engine, dataset, { ...emptyPlan(), metric: { agg: "sum", column: "Tutar" }, ...changes });
    const { lead, rest } = headline(answer, t);
    return { lead: spaces(lead), rest: spaces(rest), title: axisTitle(answer.plan, t), answer };
  };

  it("compares finished periods, not the one still running", async () => {
    const { lead, rest, answer } = await say({ dimension: { column: "Tarih", grain: "month" } });
    expect(lead).toBe("Kasım 2026: 150");
    expect(rest).toBe("Bir önceki döneme göre %25 düşüş. En yükseği Ekim 2026: 200.");
    expect(answer.partial).toBe(true);
  });
  it("gives the leader and its share", async () => {
    expect(await say({ dimension: { column: "Şehir", grain: null } })).toMatchObject({
      lead: "İstanbul ilk sırada: 300",
      rest: "Toplamdaki payı %62,5.",
      title: "Şehir bazında toplam Tutar",
    });
    expect(await say({ dimension: { column: "Şehir", grain: null }, sort: "asc" }, en)).toMatchObject({ lead: "Ankara is lowest: 180", rest: "", title: "Total Tutar by Şehir" });
  });
  it("gives a single number with the rows behind it", async () => {
    expect(await say({})).toMatchObject({ lead: "480", rest: "4 satırdan hesaplandı." });
  });
  it("says so when nothing matches", async () => {
    const nothing: Plan["filters"][number] = { type: "values", column: "Şehir", exclude: false, values: ["Van"] };
    expect((await say({ filters: [nothing] })).lead).toBe("Bu soruya uyan satır yok.");
    expect((await say({ filters: [nothing], dimension: { column: "Tarih", grain: "month" } })).lead).toBe("Bu soruya uyan satır yok.");
  });
  it("names yes, no and empty groups", async () => {
    const { answer } = await say({ dimension: { column: "Açık", grain: null } });
    expect(answer.points.map((point) => keyLabel(point.k, answer.axis, tr))).toEqual(["Evet", "Hayır"]);
    expect(keyLabel(null, answer.axis, tr)).toBe("(boş)");
  });
});

describe.each(["tr", "en"] as const)("suggested questions in %s", (language: Language) => {
  const t = messages[language];
  const rows = 3000;
  it.each(["orders", "rides"] as const)("%s: each one runs, and typing it gives the same answer", async (sample) => {
    const engine = await createTestEngine();
    const dataset = await loadSample(engine, sample, { language, today, label: "x", rows });
    const suggestions = [...suggest(dataset, t), ...dataset.columns.map((column) => suggestFor(column, dataset, t))];
    expect(suggestions.length).toBeGreaterThan(12);
    for (const { question, plan } of suggestions) {
      const answer = await runPlan(engine, dataset, plan);
      expect(answer.points.length, question).toBeGreaterThan(0);
      const typed = parseQuestion(question, dataset);
      expect(typed.unknown, question).toEqual([]);
      const read = resolvePlan(typed.plan ?? emptyPlan(), dataset);
      expect({ ...read, limit: 0 }, question).toEqual({ ...answer.plan, limit: 0 });
    }
  });
});
