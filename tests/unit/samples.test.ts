import { beforeAll, describe, expect, it } from "vitest";
import type { Engine } from "@/lib/data/engine";
import { loadSample } from "@/lib/data/samples";
import { createTestEngine } from "../engine";

let engine: Engine;
beforeAll(async () => {
  engine = await createTestEngine();
});
const today = Date.UTC(2026, 11, 24);

describe("sample data", () => {
  it("builds a million orders ending yesterday", async () => {
    const dataset = await loadSample(engine, "orders", { language: "tr", today, label: "Siparişler" });
    expect(dataset.rows).toBe(1_000_000);
    expect(dataset.anchor).toBe(today);
    const byName = Object.fromEntries(dataset.columns.map((column) => [column.name, column]));
    expect(byName["Tarih"]).toMatchObject({ role: "time", hasTime: true });
    expect(new Date(byName["Tarih"]?.max ?? 0).toISOString().slice(0, 10)).toBe("2026-12-23");
    expect(byName["Tutar"]).toMatchObject({ role: "measure", unit: "TRY", nulls: 0 });
    expect(byName["Sipariş No"]?.role).toBe("id");
    expect(byName["Adet"]?.role).toBe("measure");
    expect(byName["Şehir"]?.values[0]?.value).toBe("İstanbul");
    if (process.env.SHOW) {
      console.log(dataset.loadMs, dataset.columns.map((c) => [c.name, c.role, c.distinct, c.min, c.max, c.histogram.join(" ")].join("|")).join("\n"));
      for (const sql of [
        `select strftime("Tarih",'%Y-%m') m, count(*) n, round(sum("Tutar")/1e6,1) t from data group by 1 order by 1`,
        `select isodow("Tarih") d, count(*) n from data group by 1 order by 1`,
        `select "Kategori" k, count(*) n, round(sum("Tutar")/1e6) t from data group by 1 order by 3 desc`,
        `select "Kanal" k, count(*) n from data group by 1`,
      ]) console.log((await engine.query(sql)).map((row) => Object.values(row).join(" ")).join("\n"), "\n");
    }
  });

  it("is the same every time and follows the language", async () => {
    const load = () => loadSample(engine, "orders", { language: "en", today, label: "Orders", rows: 5000 });
    const sum = async () => (await engine.query(`SELECT sum("Amount")::DOUBLE AS s FROM data`))[0]?.s;
    await load();
    const first = await sum();
    const second = await load();
    expect(await sum()).toBe(first);
    expect(second.columns.map((column) => column.name)).toContain("City");
  });

  it("builds bike rides with weather that matters", async () => {
    const dataset = await loadSample(engine, "rides", { language: "tr", today, label: "Bisiklet" });
    expect(dataset.rows).toBe(250_000);
    expect(dataset.columns.find((column) => column.name === "Elektrikli")?.kind).toBe("boolean");
    if (process.env.SHOW) {
      console.log(dataset.loadMs, dataset.columns.map((c) => [c.name, c.role, c.distinct, c.min, c.max, c.histogram.join(" ")].join("|")).join("\n"));
      console.log((await engine.query(`select "Hava" h, count(*) n, avg("Süre") s, avg("Mesafe") m from data group by 1`)).map((row) => Object.values(row).join(" ")).join("\n"));
      console.log((await engine.query(`select month("Başlangıç") h, count(*) n from data group by 1 order by 1`)).map((row) => Object.values(row).join(" ")).join("\n"));
    }
  });
});
