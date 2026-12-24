import { TABLE } from "@/lib/plan/compile";
import { DAY_MS, isoDay, startOfDay } from "@/lib/plan/dates";
import type { Engine } from "./engine";
import { anchorFor, profileTable, type ProfileInput } from "./profile";
import type { Dataset, SampleId } from "./types";

/**
 * Made-up data, generated inside the engine so there is nothing to download. Randomness comes from
 * hashing the row number, which makes every visit produce the same table.
 */
export const SAMPLE_ROWS: Record<SampleId, number> = { orders: 1_000_000, rides: 250_000 };
export const SAMPLE_DAYS = 730;

type Language = "tr" | "en";
type Weighted = readonly (readonly [tr: string, en: string, weight: number])[];

const CITIES: Weighted = [
  ["İstanbul", "İstanbul", 30], ["Ankara", "Ankara", 14], ["İzmir", "İzmir", 12], ["Bursa", "Bursa", 9],
  ["Antalya", "Antalya", 8], ["Adana", "Adana", 6], ["Konya", "Konya", 5], ["Gaziantep", "Gaziantep", 5],
  ["Eskişehir", "Eskişehir", 4], ["Trabzon", "Trabzon", 3], ["Samsun", "Samsun", 2], ["Diyarbakır", "Diyarbakır", 2],
];
/** Category, products and a typical price in lira. */
const PRODUCTS: readonly (readonly [category: [string, string], product: [string, string], price: number, weight: number])[] = [
  [["Elektronik", "Electronics"], ["Kulaklık", "Headphones"], 1400, 9],
  [["Elektronik", "Electronics"], ["Akıllı saat", "Smart watch"], 3900, 5],
  [["Elektronik", "Electronics"], ["Klavye", "Keyboard"], 1100, 5],
  [["Ev", "Home"], ["Kahve makinesi", "Coffee machine"], 2700, 5],
  [["Ev", "Home"], ["Nevresim", "Bed linen"], 850, 8],
  [["Ev", "Home"], ["Masa lambası", "Desk lamp"], 520, 6],
  [["Giyim", "Clothing"], ["Mont", "Coat"], 1900, 6],
  [["Giyim", "Clothing"], ["Tişört", "T-shirt"], 320, 14],
  [["Giyim", "Clothing"], ["Spor ayakkabı", "Trainers"], 1750, 9],
  [["Kitap", "Books"], ["Roman", "Novel"], 190, 12],
  [["Kitap", "Books"], ["Çocuk kitabı", "Children's book"], 140, 9],
  [["Kozmetik", "Beauty"], ["Parfüm", "Perfume"], 1250, 6],
  [["Kozmetik", "Beauty"], ["Güneş kremi", "Sunscreen"], 430, 6],
];
const PAYMENTS: Weighted = [["Kredi kartı", "Credit card", 62], ["Banka kartı", "Debit card", 20], ["Havale", "Bank transfer", 7], ["Kapıda ödeme", "Cash on delivery", 11]];
const STATIONS: Weighted = [["Kadıköy", "Kadıköy", 22], ["Moda", "Moda", 17], ["Beşiktaş", "Beşiktaş", 16], ["Karaköy", "Karaköy", 12], ["Üsküdar", "Üsküdar", 11], ["Bostancı", "Bostancı", 9], ["Bebek", "Bebek", 8], ["Sarıyer", "Sarıyer", 5]];

const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
/** Repeatable random number in [0, 1) for row i. Each use has its own salt. */
const random = (salt: number) => `(hash(i * 7919 + ${salt * 104_729}) % 1000003) / 1000003.0`;

/** CASE that picks a value with the given weights from a random number column. */
function pick(random01: string, options: readonly (readonly [string, number])[]): string {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let running = 0;
  const branches = options.slice(0, -1).map(([value, weight]) => {
    running += weight;
    return `WHEN ${random01} < ${running / total} THEN ${text(value)}`;
  });
  return `CASE ${branches.join(" ")} ELSE ${text(options.at(-1)?.[0] ?? "")} END`;
}

const localized = (options: Weighted, language: Language) =>
  options.map(([tr, en, weight]) => [language === "tr" ? tr : en, weight] as const);

/** Hours of the day by weight. Orders peak in the evening, rides at commuting times. */
const hourOf = (random01: string, weights: readonly number[]) => {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let running = 0;
  return `CASE ${weights.map((weight, hour) => ((running += weight), `WHEN ${random01} < ${running / total} THEN ${hour}`)).join(" ")} ELSE 23 END`;
};
const ORDER_HOURS = [2, 1, 1, 0.5, 0.5, 1, 2, 3, 5, 7, 8, 8, 9, 8, 7, 7, 7, 8, 10, 13, 16, 17, 13, 6];
const RIDE_HOURS = [1, 0.5, 0.3, 0.2, 0.3, 1, 4, 11, 14, 8, 5, 6, 7, 6, 6, 7, 10, 15, 16, 11, 7, 5, 3, 2];

export const SAMPLE_COLUMNS = {
  orders: {
    tr: ["Sipariş No", "Tarih", "Şehir", "Kategori", "Ürün", "Kanal", "Ödeme", "Adet", "Tutar"],
    en: ["Order No", "Date", "City", "Category", "Product", "Channel", "Payment", "Quantity", "Amount"],
  },
  rides: {
    tr: ["Başlangıç", "İstasyon", "Üyelik", "Hava", "Elektrikli", "Sıcaklık", "Mesafe", "Süre"],
    en: ["Start", "Station", "Membership", "Weather", "Electric", "Temperature", "Distance", "Duration"],
  },
} as const;

/**
 * One row per record, spread over the days by weight. Rounding the running total keeps the row count
 * exact, and building in day order means nothing has to be sorted afterwards.
 */
function calendarSql(lastDay: number, rows: number, weight: string): string {
  const first = isoDay(lastDay - (SAMPLE_DAYS - 1) * DAY_MS);
  return `days AS (
  SELECT range::INTEGER AS day, DATE '${first}' + range::INTEGER AS d, (hash(range * 31 + 7) % 1000) / 1000.0 AS sky,
    14 - 11 * cos(2 * pi() * (dayofyear(DATE '${first}' + range::INTEGER) - 20) / 365) AS season
  FROM range(${SAMPLE_DAYS})
), weighted AS (
  SELECT *, ${weight} AS weight FROM days
), counted AS (
  SELECT *, round(${rows} * sum(weight) OVER (ORDER BY day) / sum(weight) OVER ())::BIGINT AS upto FROM weighted
), spans AS (
  SELECT *, coalesce(lag(upto) OVER (ORDER BY day), 0) AS since FROM counted
), records AS (
  SELECT day, d, sky, season, unnest(range(since, upto)) AS i FROM spans
)`;
}

function ordersSql(names: readonly string[], language: Language, lastDay: number, rows: number): string {
  const l = language === "tr" ? 0 : 1;
  const products = PRODUCTS.map(([, product, , weight]) => [product[l], weight] as const);
  const byProduct = (of: (product: (typeof PRODUCTS)[number]) => string) =>
    `CASE product ${PRODUCTS.map((entry) => `WHEN ${text(entry[1][l])} THEN ${of(entry)}`).join(" ")} END`;
  // The shop grows over two years, sells more at weekends, slows down in summer and peaks in November.
  const weight = `(1 + 1.6 * day / ${SAMPLE_DAYS}) * (0.9 + 0.2 * sky)
    * CASE WHEN isodow(d) >= 6 THEN 1.24 ELSE 1 END
    * CASE month(d) WHEN 11 THEN 1.45 WHEN 12 THEN 1.18 WHEN 7 THEN 0.86 WHEN 8 THEN 0.9 ELSE 1 END`;
  return `CREATE OR REPLACE TABLE ${TABLE} AS
WITH ${calendarSql(lastDay, rows, weight)}, picked AS (
  SELECT i, day, d, ${hourOf(random(2), ORDER_HOURS)} AS hour, floor(${random(3)} * 60)::INTEGER AS minute,
    ${pick(random(4), localized(CITIES, language))} AS city, ${pick(random(5), products)} AS product,
    ${random(6)} AS r6, ${random(7)} AS r7, ${random(8)} AS r8, ${random(9)} AS r9
  FROM records
), priced AS (
  SELECT *, 1 + (r6 > 0.72)::INTEGER + (r6 > 0.92)::INTEGER + (r6 > 0.98)::INTEGER AS quantity FROM picked
)
SELECT (100001 + i)::DOUBLE AS ${name(names[0])},
  d + to_minutes(hour * 60 + minute) AS ${name(names[1])},
  city AS ${name(names[2])},
  ${byProduct((entry) => text(entry[0][l]))} AS ${name(names[3])},
  product AS ${name(names[4])},
  CASE WHEN r7 < 0.38 + 0.34 * day / ${SAMPLE_DAYS} THEN ${text(language === "tr" ? "Mobil" : "Mobile")}
       WHEN r7 < 0.88 THEN 'Web' ELSE ${text(language === "tr" ? "Mağaza" : "Store")} END AS ${name(names[5])},
  ${pick("r8", localized(PAYMENTS, language))} AS ${name(names[6])},
  quantity::DOUBLE AS ${name(names[7])},
  round(quantity * ${byProduct((entry) => String(entry[2]))} * (0.7 + 0.6 * r9) * (1 + 0.25 * day / ${SAMPLE_DAYS}), 2)::DOUBLE AS ${name(names[8])}
FROM priced`;
}

function ridesSql(names: readonly string[], language: Language, lastDay: number, rows: number): string {
  const tr = language === "tr";
  // One weather per day. Rain and cold keep people off bikes.
  const weight = "(0.35 + 0.03 * season) * CASE WHEN sky < 0.52 THEN 1 WHEN sky < 0.8 THEN 0.85 ELSE 0.4 END";
  return `CREATE OR REPLACE TABLE ${TABLE} AS
WITH ${calendarSql(lastDay, rows, weight)}, picked AS (
  SELECT *, ${hourOf(random(2), RIDE_HOURS)} AS hour, floor(${random(3)} * 60)::INTEGER AS minute,
    ${pick(random(4), localized(STATIONS, language))} AS station, ${random(5)} < 0.68 AS member, ${random(6)} < 0.34 AS electric,
    ${random(7)} AS r7, ${random(8)} AS r8, ${random(9)} AS r9
  FROM records
), distances AS (
  SELECT *, round((1.1 + 4.2 * r7 * r7 + CASE WHEN member THEN 0 ELSE 1.3 END) * CASE WHEN electric THEN 1.45 ELSE 1 END, 1) AS km FROM picked
)
SELECT d + to_minutes(hour * 60 + minute) AS ${name(names[0])}, station AS ${name(names[1])},
  CASE WHEN member THEN ${text(tr ? "Abone" : "Member")} ELSE ${text(tr ? "Misafir" : "Guest")} END AS ${name(names[2])},
  CASE WHEN sky < 0.52 THEN ${text(tr ? "Güneşli" : "Sunny")} WHEN sky < 0.8 THEN ${text(tr ? "Bulutlu" : "Cloudy")} ELSE ${text(tr ? "Yağmurlu" : "Rainy")} END AS ${name(names[3])},
  electric AS ${name(names[4])},
  round(season + 5 * sin((hour - 9) * pi() / 12) + (r9 - 0.5) * 4, 1)::DOUBLE AS ${name(names[5])},
  km::DOUBLE AS ${name(names[6])},
  round(km / CASE WHEN electric THEN 0.29 ELSE 0.22 END * (0.85 + 0.4 * r8), 0)::DOUBLE AS ${name(names[7])}
FROM distances`;
}

function name(value: string | undefined): string {
  return `"${value ?? ""}"`;
}

export async function loadSample(
  engine: Engine,
  sample: SampleId,
  options: { language: Language; today: number; label: string; rows?: number },
): Promise<Dataset> {
  const started = performance.now();
  const names = SAMPLE_COLUMNS[sample][options.language];
  const lastDay = startOfDay(options.today) - DAY_MS;
  const rows = options.rows ?? SAMPLE_ROWS[sample];
  await engine.query((sample === "orders" ? ordersSql : ridesSql)(names, options.language, lastDay, rows));

  const kinds: ProfileInput["kind"][] =
    sample === "orders"
      ? ["number", "date", "text", "text", "text", "text", "text", "number", "number"]
      : ["date", "text", "text", "text", "boolean", "number", "number", "number"];
  const columns = names.map((columnName, index) => ({
    name: columnName,
    kind: kinds[index] ?? ("text" as const),
    unit: sample === "orders" && index === 8 ? ("TRY" as const) : null,
  }));
  const profile = await profileTable(engine, columns);
  return {
    id: crypto.randomUUID(),
    name: options.label,
    ...profile,
    anchor: anchorFor(profile.columns, options.today),
    notes: [],
    sample,
    loadMs: performance.now() - started,
  };
}
