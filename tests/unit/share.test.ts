import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Answer } from "@/lib/answer";
import { answerCsv, fileName, safeCell } from "@/lib/export";
import { messages } from "@/lib/i18n";
import { emptyPlan } from "@/lib/plan/schema";
import { decodeReport, encodeReport, type Report } from "@/lib/share/codec";

const answer: Answer = {
  plan: { ...emptyPlan(), metric: { agg: "sum", column: "Tutar" }, dimension: { column: "Şehir", grain: null } },
  boardFilters: [{ type: "values", column: "Kanal", exclude: false, values: ["Web", null] }],
  chart: "bar",
  axis: { kind: "category", grain: null, step: null },
  seriesAxis: null,
  unit: "TRY",
  points: [
    { k: "İstanbul", s: null, v: 1234.5678912, n: 3 },
    { k: '=HYPERLINK("https://example.com")', s: null, v: 10, n: 1 },
    { k: null, s: null, v: null, n: 1 },
  ],
  total: 1244.5678912,
  groups: 3,
  partial: false,
  anchor: Date.UTC(2026, 11, 24),
  sql: "SELECT secret_table_detail",
  ms: 12,
};
const report: Report = { title: "Özet 📊", source: "satış.csv", rows: 4, created: 1_798_000_000_000, sample: false, cards: [{ question: "en çok kim?", answer }] };
const pack = (value: unknown) => deflateRawSync(Buffer.from(typeof value === "string" ? value : JSON.stringify(value))).toString("base64url");
const unpack = async (encoded: string) => (await decodeReport(encoded)) as Report;

describe("report links", () => {
  it("carry the results there and back, and nothing else", async () => {
    const encoded = await encodeReport(report);
    expect(encoded).toMatch(/^[\w-]+$/);
    const back = await unpack(encoded);
    expect(back).toMatchObject({ title: report.title, source: report.source, rows: 4, sample: false });
    const card = back.cards[0]?.answer;
    expect(card?.points[0]).toEqual({ k: "İstanbul", s: null, v: 1234.568, n: 3 });
    expect(card?.points[2]).toEqual({ k: null, s: null, v: null, n: 1 });
    expect(card).toMatchObject({ plan: answer.plan, boardFilters: answer.boardFilters, chart: "bar", unit: "TRY", sql: "", ms: 0 });
  });

  it.each([
    ["nothing", ""],
    ["other characters", "abc<script>"],
    ["not compressed", "aGVsbG8"],
    ["not JSON", pack("hello")],
    ["another shape", pack({ v: 1, cards: [] })],
    ["another version", pack({ v: 2 })],
  ])("are refused: %s", async (_, encoded) => {
    expect(await decodeReport(encoded)).toBeNull();
  });

  it("are refused when cut short", async () => {
    const encoded = await encodeReport(report);
    expect(await decodeReport(encoded.slice(0, -20))).toBeNull();
  });

  it("cannot unpack into something huge", async () => {
    const bomb = pack(" ".repeat(50_000_000));
    expect(bomb.length).toBeLessThan(400_000);
    const before = performance.now();
    expect(await decodeReport(bomb)).toBeNull();
    expect(performance.now() - before).toBeLessThan(2000);
  });

  it("cannot smuggle in unknown charts, units or numbers", async () => {
    const forge = async (changes: object) => {
      const base = { question: "q", plan: answer.plan, boardFilters: [], chart: "bar", axis: answer.axis, seriesAxis: null, unit: null, points: [["a", null, 1, 1]], total: 1, groups: 1, partial: false, anchor: null };
      return decodeReport(pack({ v: 1, title: "t", source: "s", rows: 1, created: 1, sample: false, cards: [{ ...base, ...changes }] }));
    };
    expect(await forge({})).not.toBeNull();
    expect(await forge({ chart: "iframe" })).toBeNull();
    expect(await forge({ unit: "<b>" })).toBeNull();
    expect(await forge({ points: [["a", null, "1", 1]] })).toBeNull();
    expect(await forge({ points: Array.from({ length: 5001 }, () => ["a", null, 1, 1]) })).toBeNull();
    expect(await forge({ anchor: 9e99 })).toBeNull();
    expect(await forge({ axis: { kind: "time", grain: "month", step: null }, points: [[8e18, null, 1, 1]] })).toBeNull();
  });
});

describe("CSV export", () => {
  it("opens cleanly in Turkish Excel and defuses formulas", () => {
    expect(answerCsv(answer, messages.tr)).toBe(`\uFEFFŞehir;Toplam Tutar\nİstanbul;1234,5678912\n"'=HYPERLINK(""https://example.com"")";10\n(boş);`);
  });
  it("uses commas and dots in English", () => {
    expect(answerCsv(answer, messages.en).split("\n")[1]).toBe("İstanbul,1234.5678912");
  });
  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1"])("marks %j as text", (value) => expect(safeCell(value)).toBe(`'${value}`));
  it("leaves ordinary names alone", () => expect(safeCell("İstanbul - Kadıköy")).toBe("İstanbul - Kadıköy"));
});

describe("file names", () => {
  it.each([
    ["En çok hangi şehir satıyor?", "En çok hangi şehir satıyor.csv"],
    ["../../etc/passwd", "etc passwd.csv"],
    ["", "dokum.csv"],
    ["???", "dokum.csv"],
  ])("%j", (title, expected) => expect(fileName(title, "csv")).toBe(expected));
});
