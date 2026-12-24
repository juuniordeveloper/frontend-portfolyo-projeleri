import type { Aggregation, DatePart, Grain, PeriodUnit, Plan } from "./schema";

/**
 * Words the local parser knows, in Turkish and English, already folded (see text.ts). Entries are
 * stems: "sehir" also matches "şehirlere" and "şehirde".
 */
export type Meaning =
  | { type: "agg"; agg: Aggregation }
  | { type: "superlative"; direction: "desc" | "asc" }
  | { type: "dimensionAfter" }
  | { type: "dimensionBefore" }
  | { type: "grain"; grain: Grain }
  | { type: "timeline" }
  | { type: "period"; unit: PeriodUnit; mode: "calendar" | "rolling"; n: number }
  | { type: "rolling" }
  | { type: "datepart"; part: DatePart; values: number[] }
  | { type: "transform"; transform: Plan["transform"] }
  | { type: "distribution" }
  | { type: "relation" }
  | { type: "above" }
  | { type: "below" }
  | { type: "atLeast" }
  | { type: "between" }
  | { type: "exclude" }
  | { type: "chart"; chart: Plan["chart"] }
  | { type: "sales" }
  | { type: "rows" }
  | { type: "what" }
  | { type: "who" }
  | { type: "where" }
  | { type: "limit" }
  | { type: "stop" };

const entries: [string, Meaning][] = [];
const add = (phrases: string, meaning: Meaning) => {
  for (const phrase of phrases.split(",")) entries.push([phrase.trim(), meaning]);
};

add("kac tane, kac, sayi, sayisi, how many, number of, count", { type: "agg", agg: "count" });
add("toplam, total, sum, overall", { type: "agg", agg: "sum" });
add("ortalama, average, avg, mean", { type: "agg", agg: "avg" });
add("medyan, ortanca, median, tipik, typical", { type: "agg", agg: "median" });
add("maksimum, azami, maximum, max", { type: "agg", agg: "max" });
add("minimum, asgari, min", { type: "agg", agg: "min" });
add("farkli, benzersiz, tekil, unique, distinct, different", { type: "agg", agg: "distinct" });

add(
  "en cok, en fazla, en yuksek, en buyuk, en iyi, en pahali, en uzun, en yogun, en populer, en kalabalik, en islek, most, highest, best, largest, biggest, longest, busiest, most expensive, most popular, greatest",
  { type: "superlative", direction: "desc" },
);
add("en az, en dusuk, en kucuk, en kotu, en ucuz, en kisa, en sakin, en tenha, least, lowest, fewest, worst, smallest, cheapest, shortest, quietest", {
  type: "superlative",
  direction: "asc",
});
add("ilk, top, first", { type: "limit" });

add("gore, bazinda, bazli, basina, kirilimi, kiriliminda", { type: "dimensionBefore" });
add("hangi, her, her bir, by, per, each, which, across, for each", { type: "dimensionAfter" });

add("yillik, yearly, annual, annually", { type: "grain", grain: "year" });
add("yil, year", { type: "grain", grain: "year" });
add("ceyrek, ceyreklik, quarter, quarterly", { type: "grain", grain: "quarter" });
add("ay, aylik, month, monthly", { type: "grain", grain: "month" });
add("hafta, haftalik, week, weekly", { type: "grain", grain: "week" });
add("gunluk, daily", { type: "grain", grain: "day" });
add("gun, haftanin gunu, day, weekday, day of the week, day of week", { type: "grain", grain: "weekday" });
add("saat, saatlik, saat kac, hour, hourly, time of day, hour of the day, hour of day", { type: "grain", grain: "hour" });
add("zaman icinde, zamanla, zaman, seyri, gidisat, gidisati, trend, over time, time, ne zaman, when, timeline", { type: "timeline" });

add("bugun, today", { type: "period", unit: "day", mode: "calendar", n: 0 });
add("dun, yesterday", { type: "period", unit: "day", mode: "calendar", n: -1 });
for (const [words, unit] of [
  ["gun|day", "day"],
  ["hafta|week", "week"],
  ["ay|month", "month"],
  ["ceyrek|quarter", "quarter"],
  ["yil|year", "year"],
] as const) {
  const [tr, en] = words.split("|");
  if (unit !== "day") {
    add(`bu ${tr}, this ${en}`, { type: "period", unit, mode: "calendar", n: 0 });
    add(`gecen ${tr}, onceki ${tr}, last ${en}, previous ${en}`, { type: "period", unit, mode: "calendar", n: -1 });
  }
  add(`son ${tr}, past ${en}`, { type: "period", unit, mode: "rolling", n: 1 });
}
add("son, last, past", { type: "rolling" });

const MONTHS = "ocak january jan|subat february feb|mart march|nisan april|mayis may|haziran june|temmuz july|agustos august|eylul september|ekim october|kasim november|aralik december";
MONTHS.split("|").forEach((names, index) => {
  for (const month of names.split(" ")) {
    add(`${month}, ${month} ayi`, { type: "datepart", part: "month", values: [index + 1] });
  }
});
const WEEKDAYS = "pazartesi monday|sali tuesday|carsamba wednesday|persembe thursday|cuma friday|cumartesi saturday|pazar sunday";
WEEKDAYS.split("|").forEach((names, index) => {
  add(names.replace(" ", ","), { type: "datepart", part: "weekday", values: [index + 1] });
});
add("hafta sonu, haftasonu, weekend", { type: "datepart", part: "weekday", values: [6, 7] });
add("hafta ici, haftaici, weekdays, working days", { type: "datepart", part: "weekday", values: [1, 2, 3, 4, 5] });
add("sabah, sabahlari, morning", { type: "datepart", part: "hour", values: [6, 7, 8, 9, 10, 11] });
add("ogleden sonra, afternoon", { type: "datepart", part: "hour", values: [12, 13, 14, 15, 16, 17] });
add("aksam, aksamlari, evening", { type: "datepart", part: "hour", values: [18, 19, 20, 21, 22] });
add("gece, geceleri, night", { type: "datepart", part: "hour", values: [23, 0, 1, 2, 3, 4, 5] });

add("yuzde, yuzdesi, oran, orani, pay, payi, share, percentage, percent, proportion", { type: "transform", transform: "share" });
add("kumulatif, birikimli, cumulative, running total", { type: "transform", transform: "cumulative" });
add("buyume, buyume orani, artis, artis orani, degisim orani, growth, growth rate, change", { type: "transform", transform: "change" });
add("dagilim, dagilimi, distribution, histogram", { type: "distribution" });
add("iliski, iliskisi, arasindaki iliski, etkisi, etkiliyor, nasil etkiliyor, bagli, relationship, relation, affect, effect, versus, vs, depend, depends on", { type: "relation" });

add("uzeri, uzerinde, uzerindeki, ustu, ustunde, ustundeki, fazla, buyuk, asan, over, above, more than, greater than, higher than", { type: "above" });
add("alti, altinda, altindaki, kucuk, dusuk, under, below, less than, fewer than, lower than", { type: "below" });
add("en az, at least", { type: "atLeast" });
add("arasi, arasinda, arasindaki, between", { type: "between" });
add("haric, disinda, disindaki, olmayan, except, excluding, without, not, other than", { type: "exclude" });

add("cizgi grafik, cizgi, line chart, line graph", { type: "chart", chart: "line" });
add("cubuk grafik, bar grafik, bar chart", { type: "chart", chart: "bar" });
add("sutun grafik, column chart", { type: "chart", chart: "column" });
add("isi haritasi, heatmap, heat map", { type: "chart", chart: "heatmap" });
add("tablo, tablosu, tablo olarak, table, as a table, liste, listesi", { type: "chart", chart: "table" });

add(
  "satis, sat, satmis, satti, satilmis, satildi, satilan, satan, satiyor, satiliyor, sattik, satmisiz, satiyoruz, sattim, satmisim, satiyorum, satilir, satar, kazandik, kazanmisiz, kazaniyoruz, kazandim, kazandi, kazanmis, kazandirmis, kazandiran, getirmis, getiren, sales, sell, selling, sold, sells, earn, earned",
  { type: "sales" },
);
add(
  "siparis, siparisler, satir, kayit, islem, kiralama, kiralaniyor, kiralanmis, kiralandi, surus, yogunluk, yogun, yogunuz, kalabalik, hareketli, yolculuk, busy, order, orders, row, record, transaction, ride, rides, trip, rental, entry, entries",
  { type: "rows" },
);
add("ne, neyi, what", { type: "what" });
add("kim, kimler, who", { type: "who" });
add("nerede, nereden, nereye, where", { type: "where" });

add(
  `ve, ile, icin, peki, acaba, lutfen, yani, simdi, sepet, yontem, durum, bisiklet, bike, bikes, bicycle, method, de, da, ki, mi, mu, bir, bu, su, o, olan, olarak, var, vardi, goster, gosterir, listele, ver, bana, bul, hesapla, karsilastir,
   karsilastirma, nedir, neler, nasil, kadar, olmus, oldu, oluyor, yapilmis, yapildi, yapiliyor, yapilan, yaptik, yapmisiz, yapiyoruz, aldik, almisiz, aliyoruz, gelmis, geldi, geliyor, gelen, verilmis, verildi,
   veriliyor, verilen, alinmis, alindi, alinan, alan, edilmis, edildi, edilen, gore, gun icinde, tum, butun, hepsi, genel, grafik, grafigi, deger, degeri,
   ya, veya, ama, sadece, yalnizca, en, daha, cok, siralama, sirala, siralamasi, kacta, icinde, boyunca, itibariyla, adet, tane, tl, lira, dakika, km, ait,
   suruyor, surmus, surer, tutuyor, tutmus, yapan, veren, kullanan, kullanilan, kullanilmis, tercih edilen, tercih, edilen, popular, populer,
   the, a, an, is, are, was, were, do, does, did, in, on, at, of, for, to, from, with, and, or, me, us, we, our, i, my, show, give, list, find, tell,
   get, compare, please, have, has, had, been, be, there, it, that, this, how, much, many, come, came, comes, made, make, get, all, only, just, than,
   chart, graph, value, values, breakdown, broken down, split, during, within, long, take, takes, taken, last, happen, happens, placed, used, people, did we`,
  { type: "stop" },
);

export interface LexiconEntry {
  words: string[];
  meaning: Meaning;
}

/** Longest phrases first, so "en az" wins over "en" and "hafta sonu" over "hafta". */
export const LEXICON: readonly LexiconEntry[] = entries
  .map(([phrase, meaning]) => ({ words: phrase.split(/\s+/).filter(Boolean), meaning }))
  .filter((entry) => entry.words.length > 0)
  .sort((a, b) => b.words.length - a.words.length);

/**
 * Words people use for the same column. A question word matches a column when both fall in one group.
 * `additive: false` marks amounts that make sense averaged but not added up, such as prices or ages.
 */
export const CONCEPTS: readonly { words: string[]; additive?: false; kind?: "sales" | "item" | "person" | "place" }[] = [
  { words: "ciro satis gelir hasilat tutar kazanc revenue sales income amount turnover total".split(" "), kind: "sales" },
  { words: "fiyat price birim".split(" "), additive: false },
  { words: "adet miktar quantity qty units".split(" ") },
  { words: "sehir il city town kent".split(" "), kind: "place" },
  { words: "ilce district semt mahalle".split(" "), kind: "place" },
  { words: "ulke country".split(" "), kind: "place" },
  { words: "bolge region area".split(" "), kind: "place" },
  { words: "sube magaza branch store shop".split(" "), kind: "place" },
  { words: "istasyon station durak".split(" "), kind: "place" },
  { words: "urun product item mal".split(" "), kind: "item" },
  { words: "marka brand".split(" "), kind: "item" },
  { words: "model".split(" "), kind: "item" },
  { words: "kategori category tur type cesit".split(" "), kind: "item" },
  { words: "musteri customer client".split(" "), kind: "person" },
  { words: "calisan personel employee staff".split(" "), kind: "person" },
  { words: "satici temsilci seller salesperson rep".split(" "), kind: "person" },
  { words: "ad isim name".split(" "), kind: "person" },
  { words: "kanal channel".split(" ") },
  { words: "odeme payment".split(" ") },
  { words: "departman department birim".split(" ") },
  { words: "maas ucret salary wage".split(" "), additive: false },
  { words: "puan rating score skor yildiz".split(" "), additive: false },
  { words: "sure duration".split(" "), additive: false },
  { words: "mesafe distance".split(" "), additive: false },
  { words: "yas age".split(" "), additive: false },
  { words: "sicaklik temperature".split(" "), additive: false },
  { words: "agirlik weight kilo".split(" "), additive: false },
  { words: "indirim discount iskonto".split(" "), additive: false },
  { words: "oran rate ratio yuzde".split(" "), additive: false },
  { words: "cinsiyet gender sex".split(" ") },
  { words: "hava weather".split(" ") },
  { words: "uyelik membership uye member abonelik subscription".split(" ") },
  { words: "elektrikli electric".split(" ") },
  { words: "kar profit margin".split(" ") },
  { words: "maliyet cost gider expense harcama spending".split(" ") },
  { words: "stok stock inventory".split(" ") },
  { words: "iade return refund".split(" ") },
  { words: "durum status".split(" ") },
  { words: "tarih date".split(" ") },
];
