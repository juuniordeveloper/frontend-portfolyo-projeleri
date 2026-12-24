import { beforeAll, describe, expect, it } from "vitest";
import { loadSample } from "@/lib/data/samples";
import type { Dataset } from "@/lib/data/types";
import { parseNumber, parseQuestion } from "@/lib/plan/parse";
import type { Plan } from "@/lib/plan/schema";
import { createTestEngine } from "../engine";

const today = Date.UTC(2026, 11, 24);
let orders: Dataset;
let rides: Dataset;
beforeAll(async () => {
  const engine = await createTestEngine();
  orders = await loadSample(engine, "orders", { language: "tr", today, label: "", rows: 5000 });
  rides = await loadSample(engine, "rides", { language: "tr", today, label: "", rows: 5000 });
});

/** A short form that is easy to read in a table: "sum(Tutar) by Şehir". */
function describePlan(plan: Plan | null): string {
  if (!plan) return "null";
  const group = (dimension: Plan["dimension"]) => (dimension ? dimension.column + (dimension.grain ? `/${dimension.grain}` : "") : "");
  return [
    `${plan.metric.agg}(${plan.metric.column ?? ""})`,
    plan.dimension && `by ${group(plan.dimension)}`,
    plan.series && `x ${group(plan.series)}`,
    plan.transform !== "none" && plan.transform,
    plan.sort !== "desc" && plan.sort,
    plan.limit !== 10 && `top${plan.limit}`,
    plan.chart !== "auto" && plan.chart,
    ...plan.filters.map((filter) => {
      switch (filter.type) {
        case "values":
          return `[${filter.column}${filter.exclude ? "!=" : "="}${filter.values.join("|")}]`;
        case "contains":
          return `[${filter.column}~${filter.text}]`;
        case "range":
          return `[${filter.column} ${filter.min ?? ""}..${filter.max ?? ""}${filter.exclusive ? " excl" : ""}]`;
        case "dates":
          return `[${filter.from}..${filter.to}]`;
        case "period":
          return `[${filter.mode} ${filter.n} ${filter.unit}]`;
        case "datepart":
          return `[${filter.part} ${filter.values.join(",")}]`;
      }
    }),
  ]
    .filter(Boolean)
    .join(" ");
}

const ordersCases: [question: string, plan: string][] = [
  ["Geçen ay en çok ne satmış?", "sum(Tutar) by Ürün [calendar -1 month]"],
  ["En çok hangi şehir satmış?", "sum(Tutar) by Şehir"],
  ["Şehirlere göre toplam tutar", "sum(Tutar) by Şehir"],
  ["Aylara göre ciro", "sum(Tutar) by Tarih/month"],
  ["aylık satış", "sum(Tutar) by Tarih/month"],
  ["Geçen ay ne kadar sattık?", "sum(Tutar) [calendar -1 month]"],
  ["geçen ay en çok hangi şehre satmışız", "sum(Tutar) by Şehir [calendar -1 month]"],
  ["bu yıl aylara göre ne kadar kazandık?", "sum(Tutar) by Tarih/month [calendar 0 year]"],
  ["Peki en çok ne satmışız?", "sum(Tutar) by Ürün"],
  ["Hangi gün hangi saat yoğun?", "count() by Tarih/weekday x Tarih/hour"],
  ["Hangi gün en yoğun?", "count() by Tarih/weekday"],
  ["Saat kaçta en çok sipariş geliyor?", "count() by Tarih/hour"],
  ["İstanbul'da en çok satan 5 ürün", "sum(Tutar) by Ürün top5 [Şehir=İstanbul]"],
  ["Ortalama sepet tutarı kanala göre", "avg(Tutar) by Kanal"],
  ["Kaç sipariş var?", "count()"],
  ["Toplam ciro ne kadar?", "sum(Tutar)"],
  ["Kaç farklı ürün var?", "distinct(Ürün)"],
  ["kaç şehir var", "distinct(Şehir)"],
  ["2025'te kategorilere göre satış", "sum(Tutar) by Kategori [year 2025]"],
  ["Kasım 2026'da en çok satan ürünler", "sum(Tutar) by Ürün [2026-11-01..2026-11-30]"],
  ["son 30 günde günlük sipariş sayısı", "count() by Tarih/day [rolling 30 day]"],
  ["son 3 ay kanal payları", "count() by Kanal share [rolling 3 month]"],
  ["Hafta sonu satışları şehirlere göre", "sum(Tutar) by Şehir [weekday 6,7]"],
  ["5.000 TL üzeri siparişler hangi şehirden?", "count() by Şehir [Tutar 5000.. excl]"],
  ["1000 ile 2000 TL arasındaki sipariş sayısı", "count() [Tutar 1000..2000]"],
  ["Ankara hariç şehirlere göre ciro", "sum(Tutar) by Şehir [Şehir!=Ankara]"],
  ["İstanbul ile Ankara'yı karşılaştır", "count() by Şehir [Şehir=İstanbul|Ankara]"],
  ["Aylara ve kanala göre ciro", "sum(Tutar) by Tarih/month x Kanal"],
  ["Günlere ve saatlere göre sipariş yoğunluğu", "count() by Tarih/weekday x Tarih/hour"],
  ["kategori ve şehre göre ciro", "sum(Tutar) by Kategori x Şehir"],
  ["Kredi kartıyla yapılan siparişlerin aylık sayısı", "count() by Tarih/month [Ödeme=Kredi kartı]"],
  ["En az satan 3 kategori", "sum(Tutar) by Kategori asc top3"],
  ["Tutar dağılımı", "count() by Tutar"],
  ["Ödeme yöntemlerinin dağılımı", "count() by Ödeme share"],
  ["kümülatif ciro", "sum(Tutar) by Tarih cumulative"],
  ["aylık büyüme oranı", "count() by Tarih/month change"],
  ["En yüksek tutar kaç?", "max(Tutar)"],
  ["medyan tutar kategorilere göre", "median(Tutar) by Kategori"],
  ["ciro zaman içinde nasıl", "sum(Tutar) by Tarih"],
  ["toplam adet ürünlere göre tablo olarak", "sum(Adet) by Ürün table"],
  // English over a Turkish file
  ["Which city sold the most last month?", "sum(Tutar) by Şehir [calendar -1 month]"],
  ["monthly revenue by channel", "sum(Tutar) by Tarih/month x Kanal"],
  ["average amount per category", "avg(Tutar) by Kategori"],
  ["top 5 products in 2026", "count() by Ürün top5 [year 2026]"],
  ["how many orders over 1,500", "count() [Tutar 1500.. excl]"],
  ["busiest hour of the day", "count() by Tarih/hour"],
];

const ridesCases: [string, string][] = [
  ["En kalabalık istasyonlar", "count() by İstasyon"],
  ["Hava durumuna göre ortalama süre", "avg(Süre) by Hava"],
  ["Sıcaklığa göre kiralama sayısı", "count() by Sıcaklık"],
  ["Sıcaklık süreyi nasıl etkiliyor?", "avg(Süre) by Sıcaklık"],
  ["Mesafe ile süre arasındaki ilişki", "avg(Süre) by Mesafe"],
  ["Yağmurlu günlerde kaç sürüş yapılmış", "count() [Hava=Yağmurlu]"],
  ["elektrikli olanlarda ortalama mesafe", "avg(Mesafe) by Elektrikli"],
  ["Hangi saatte en çok bisiklet kiralanıyor", "count() by Başlangıç/hour"],
  ["average duration by membership", "avg(Süre) by Üyelik"],
];

describe("questions about orders", () => {
  it.each(ordersCases)("%s", (question, expected) => {
    expect(describePlan(parseQuestion(question, orders).plan)).toBe(expected);
  });
});
describe("questions about rides", () => {
  it.each(ridesCases)("%s", (question, expected) => {
    expect(describePlan(parseQuestion(question, rides).plan)).toBe(expected);
  });
});

describe("what it does not know", () => {
  it("says which words it could not use", () => {
    const { unknown, plan } = parseQuestion("Müşteri sadakati şehirlere göre nasıl?", orders);
    expect(unknown).toEqual(["Müşteri", "sadakati"]);
    expect(plan).not.toBeNull();
  });
  it("gives up on questions that have nothing to do with the data", () => {
    expect(parseQuestion("Merhaba dünya", orders).plan).toBeNull();
    expect(parseQuestion("", orders).plan).toBeNull();
    expect(parseQuestion("???", orders).plan).toBeNull();
  });
  it("understands the ordinary questions completely", () => {
    const partly = [...ordersCases.map(([q]) => [q, orders] as const), ...ridesCases.map(([q]) => [q, rides] as const)]
      .map(([question, dataset]) => [question, parseQuestion(question, dataset).unknown] as const)
      .filter(([, unknown]) => unknown.length > 0);
    expect(partly.map(([question, unknown]) => `${question}: ${unknown.join(", ")}`).join("\n")).toBe("");
  });
});

describe("numbers in questions", () => {
  it.each([["1.250,50", 1250.5], ["1,250.50", 1250.5], ["1.250", 1250], ["1,250", 1250], ["12,5", 12.5], ["0.75", 0.75], ["1.000.000", 1_000_000], ["42", 42]])("%s", (raw, value) => {
    expect(parseNumber(raw)).toBe(value);
  });
});
