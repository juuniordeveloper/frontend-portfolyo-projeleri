import type { ColumnMeta, Dataset } from "@/lib/data/types";
import { fold, matchesStem, tokenize, type Token } from "@/lib/text";
import { DAY_MS, isoDay, utc } from "./dates";
import { CONCEPTS, LEXICON, type Meaning } from "./lexicon";
import { DEFAULT_LIMIT, emptyPlan, type Dimension, type Filter, type Metric, type Plan } from "./schema";

export interface ParseResult {
  /** null when nothing in the question could be tied to the data. */
  plan: Plan | null;
  /** Words that were not understood. Empty means the plan covers the whole question. */
  unknown: string[];
}

type Item =
  | { type: "column"; column: ColumnMeta; suffix: string; loose: boolean; at: number }
  | { type: "value"; column: ColumnMeta; value: string; at: number }
  | { type: "number"; value: number; at: number; token: Token }
  | { type: "meaning"; meaning: Meaning; /** Its last word, folded. */ word: string; at: number }
  | { type: "unknown"; raw: string; at: number };

const wordsOf = (name: string) =>
  fold(name.replace(/([a-z\u00e0-\u024f])([A-Z\u00c0-\u00de])/g, "$1 $2"))
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const conceptsOf = (column: ColumnMeta) =>
  CONCEPTS.filter((concept) => wordsOf(column.name).some((word) => concept.words.some((known) => matchesStem(word, known))));

function matchesPhrase(tokens: readonly Token[], at: number, words: readonly string[]): boolean {
  return words.every((word, offset) => {
    const token = tokens[at + offset];
    return token !== undefined && matchesStem(token.text, word);
  });
}

/** "1.250,50" and "1,250.50" both read as 1250.5; "1.250" as 1250, since nobody types three decimals. */
export function parseNumber(raw: string): number {
  const lastDot = raw.lastIndexOf(".");
  const lastComma = raw.lastIndexOf(",");
  const decimalAt = Math.max(lastDot, lastComma);
  if (decimalAt < 0) return Number(raw);
  const decimals = raw.length - decimalAt - 1;
  const repeated = raw.split(raw[decimalAt] as string).length > 2;
  if (decimals === 3 || repeated) {
    if (lastDot < 0 || lastComma < 0 || repeated) return Number(raw.replace(/[.,]/g, ""));
  }
  return Number(`${raw.slice(0, decimalAt).replace(/[.,]/g, "")}.${raw.slice(decimalAt + 1)}`);
}

/** Reads the question left to right, always taking the longest phrase that means something. */
function scan(question: string, columns: readonly ColumnMeta[]): Item[] {
  const tokens = tokenize(question);
  const names = columns
    .map((column) => ({ column, words: wordsOf(column.name) }))
    .filter((entry) => entry.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length);
  const values = columns
    .flatMap((column) => column.values.map(({ value }) => ({ column, value, words: wordsOf(value) })))
    .filter((entry) => entry.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length);

  const items: Item[] = [];
  let at = 0;
  while (at < tokens.length) {
    const token = tokens[at] as Token;
    const name = names.find((entry) => matchesPhrase(tokens, at, entry.words));
    const value = values.find((entry) =>
      // Very short values ("M", "XL") only match when typed exactly.
      entry.words.join("").length <= 2 ? entry.words.length === 1 && token.text === entry.words[0] : matchesPhrase(tokens, at, entry.words),
    );
    const known = LEXICON.find((entry) => matchesPhrase(tokens, at, entry.words));
    const length = Math.max(name?.words.length ?? 0, value?.words.length ?? 0, known?.words.length ?? 0);

    // On a tie the file wins over the dictionary: a column called "Ay" is that column.
    if (name && name.words.length === length) {
      const last = tokens[at + length - 1] as Token;
      items.push({ type: "column", column: name.column, suffix: last.suffix || last.text.slice(name.words.at(-1)?.length), loose: false, at });
      at += length;
    } else if (value && value.words.length === length) {
      items.push({ type: "value", column: value.column, value: value.value, at });
      at += length;
    } else if (/^\d/.test(token.text)) {
      items.push({ type: "number", value: parseNumber(token.text), token, at });
      at += 1;
    } else {
      const loose = known && known.words.length > 1 ? null : bySynonym(token, columns);
      const stop = known?.meaning.type === "stop";
      if (loose && (!known || stop || known.meaning.type === "sales" || known.meaning.type === "rows")) {
        items.push({ type: "column", column: loose, suffix: token.suffix, loose: true, at });
      } else if (known) items.push({ type: "meaning", meaning: known.meaning, word: tokens[at + known.words.length - 1]?.text ?? "", at });
      else if (!/^[₺$€£%]$/.test(token.text)) items.push({ type: "unknown", raw: token.raw, at });
      at += known ? known.words.length : 1;
    }
  }
  return items;
}

/** "city" finds the column "Şehir", and "sipariş" finds "Sipariş Tutarı" when only one column has that word. */
function bySynonym(token: Token, columns: readonly ColumnMeta[]): ColumnMeta | null {
  const concepts = CONCEPTS.filter((concept) => concept.words.some((word) => matchesStem(token.text, word)));
  const usable = columns.filter((column) => column.role !== "id");
  for (const concept of concepts) {
    const matches = usable.filter((column) => conceptsOf(column).includes(concept));
    const numeric = matches.filter((column) => column.role === "measure");
    if (concept.kind === "sales" && numeric.length > 0) return numeric.find((column) => column.unit) ?? numeric[0] ?? null;
    if (matches.length > 0) return matches[0] ?? null;
  }
  if (token.text.length < 4) return null;
  const partial = usable.filter((column) => {
    const words = wordsOf(column.name);
    return words.length > 1 && words.some((word) => word.length >= 4 && matchesStem(token.text, word));
  });
  return partial.length === 1 ? (partial[0] ?? null) : null;
}

export function defaultAggregation(column: ColumnMeta): "sum" | "avg" {
  if (column.unit === "percent") return "avg";
  return conceptsOf(column).some((concept) => concept.additive === false) ? "avg" : "sum";
}

/** The number people most likely mean by "sales": money first, then anything that can be added up. */
export function mainMeasure(columns: readonly ColumnMeta[]): ColumnMeta | null {
  const measures = columns.filter((column) => column.role === "measure");
  return (
    measures.find((column) => conceptsOf(column).some((concept) => concept.kind === "sales")) ??
    measures.find((column) => column.unit && column.unit !== "percent" && defaultAggregation(column) === "sum") ??
    measures.find((column) => defaultAggregation(column) === "sum") ??
    null
  );
}

const isGrouping = (column: ColumnMeta) => column.kind === "text" || column.kind === "boolean" || column.role === "dimension";

export function parseQuestion(question: string, dataset: Pick<Dataset, "columns" | "anchor">): ParseResult {
  const { columns, anchor } = dataset;
  const items = scan(question, columns);
  const unknown = items.filter((item) => item.type === "unknown").map((item) => item.raw);
  const time = columns.find((column) => column.role === "time") ?? null;
  const plan = emptyPlan();

  const meanings = items.filter((item) => item.type === "meaning");
  const has = <T extends Meaning["type"]>(type: T) =>
    meanings.map((item) => item.meaning).find((meaning): meaning is Extract<Meaning, { type: T }> => meaning.type === type);
  const next = (index: number) => items[index + 1];
  const isStop = (item: Item | undefined) => item?.type === "meaning" && item.meaning.type === "stop";

  const used = new Set<Item>();
  const filters: Filter[] = [];
  const dimensions: Dimension[] = [];
  const addDimension = (dimension: Dimension) => {
    if (!dimensions.some((entry) => entry.column === dimension.column && entry.grain === dimension.grain)) dimensions.push(dimension);
  };

  // 1. Numbers: limits, ranges, years and "last 30 days".
  let limit: number | null = null;
  const ranges: { min: number | null; max: number | null; exclusive: boolean; at: number }[] = [];
  const years: number[] = [];
  let period: Extract<Filter, { type: "period" }> | null = null;

  items.forEach((item, index) => {
    if (item.type !== "number" || used.has(item)) return;
    const meaningAt = (offset: number) => {
      const other = items[index + offset];
      return other?.type === "meaning" ? other.meaning : null;
    };
    // Skip units and filler: "500 TL üzeri", "more than 500".
    const after = isStop(items[index + 1]) ? meaningAt(2) : meaningAt(1);
    const before = isStop(items[index - 1]) ? meaningAt(-2) : meaningAt(-1);
    const follower = isStop(items[index + 1]) ? items[index + 2] : items[index + 1];

    const grainAfter = after?.type === "grain" ? after.grain : null;
    if (time && before?.type === "rolling" && grainAfter && item.value >= 1 && item.value <= 1000) {
      const unit = grainAfter === "weekday" ? "day" : grainAfter === "hour" ? null : grainAfter;
      if (unit) {
        period = { type: "period", column: time.name, unit, mode: "rolling", n: Math.round(item.value) };
        used.add(item);
        for (const offset of [-1, 1]) if (items[index + offset]) used.add(items[index + offset] as Item);
        return;
      }
    }
    const nextNumber = items.slice(index + 1, index + 4).find((other) => other.type === "number");
    if ((before?.type === "between" || items.slice(index + 1, index + 6).some((other) => other.type === "meaning" && other.meaning.type === "between")) && nextNumber) {
      if (time && isYear(item) && isYear(nextNumber)) {
        filters.push({ type: "dates", column: time.name, from: `${item.value}-01-01`, to: `${nextNumber.value}-12-31` });
      } else ranges.push({ min: Math.min(item.value, nextNumber.value), max: Math.max(item.value, nextNumber.value), exclusive: false, at: index });
      used.add(item);
      used.add(nextNumber);
      return;
    }
    if (after?.type === "above" || before?.type === "above") ranges.push({ min: item.value, max: null, exclusive: true, at: index });
    else if (after?.type === "below" || before?.type === "below") ranges.push({ min: null, max: item.value, exclusive: true, at: index });
    else if (before?.type === "atLeast" || (before?.type === "superlative" && before.direction === "asc" && !(follower?.type === "column" && isGrouping(follower.column)))) {
      ranges.push({ min: item.value, max: null, exclusive: false, at: index });
      const superlative = items[index - 1];
      if (superlative) used.add(superlative);
    } else if (time && isYear(item)) years.push(item.value);
    else if (Number.isInteger(item.value) && item.value >= 1 && item.value <= 100) limit = item.value;
    else unknown.push(item.token.raw);
    used.add(item);
  });

  // 2. Dates in words: "geçen ay", "Mart 2026", "hafta sonu".
  const months = meanings.map((item) => item.meaning).filter((meaning) => meaning.type === "datepart");
  const monthValues = months.filter((meaning) => meaning.part === "month").flatMap((meaning) => meaning.values);
  if (time) {
    const spoken = has("period");
    if (spoken) period = { type: "period", column: time.name, unit: spoken.unit, mode: spoken.mode, n: spoken.n };
    if (period) filters.push(period);
    if (years.length === 1 && monthValues.length === 1) {
      const from = utc(years[0] as number, (monthValues[0] as number) - 1);
      const to = utc(years[0] as number, monthValues[0] as number) - DAY_MS;
      filters.push({ type: "dates", column: time.name, from: isoDay(from), to: isoDay(to) });
    } else {
      if (years.length > 0) filters.push({ type: "datepart", column: time.name, part: "year", values: years });
      if (monthValues.length > 0) filters.push({ type: "datepart", column: time.name, part: "month", values: monthValues });
    }
    for (const part of ["weekday", "hour"] as const) {
      const values = months.filter((meaning) => meaning.part === part).flatMap((meaning) => meaning.values);
      if (values.length > 0 && (part === "weekday" || time.hasTime)) filters.push({ type: "datepart", column: time.name, part, values });
    }
  }

  // 3. Values from the file: "İstanbul'da", "Ankara hariç".
  const byColumn = new Map<string, { exclude: boolean; values: string[] }>();
  items.forEach((item, index) => {
    if (item.type !== "value") return;
    const near = [items[index - 1], isStop(items[index - 1]) ? items[index - 2] : undefined, next(index), isStop(next(index)) ? items[index + 2] : undefined];
    const exclude = near.some((other) => other?.type === "meaning" && other.meaning.type === "exclude");
    const key = `${item.column.name}\u0000${exclude}`;
    const entry = byColumn.get(key) ?? { exclude, values: [] };
    entry.values.push(item.value);
    byColumn.set(key, entry);
  });
  for (const [key, entry] of byColumn) {
    const column = key.split("\u0000")[0] as string;
    filters.push({ type: "values", column, ...entry });
    // "İstanbul ile Ankara'yı karşılaştır" wants the two side by side.
    if (entry.values.length > 1 && !entry.exclude) addDimension({ column, grain: null });
  }

  // 4. Which mentioned columns are groupings, and which is being measured.
  const mentioned = items.flatMap((item, index) => (item.type === "column" ? [{ item, index }] : []));
  const markedAsGroup = ({ index }: { index: number }) => {
    const previous = isStop(items[index - 1]) && items[index - 2]?.type === "meaning" ? items[index - 2] : items[index - 1];
    if (previous?.type === "meaning" && previous.meaning.type === "dimensionAfter") return true;
    // "şehir ve kategoriye göre": the marker covers every column it follows.
    for (let i = index + 1; i < items.length; i++) {
      const other = items[i];
      if (other?.type === "meaning" && other.meaning.type === "dimensionBefore") return true;
      if (!(other?.type === "column" || isStop(other) || (other?.type === "meaning" && other.meaning.type === "grain"))) return false;
    }
    return false;
  };
  /** Numbers are usually measured, so "tutar kategorilere göre" must not group by amount. */
  const directlyMarked = ({ index }: { index: number }) => {
    const [previous, following] = [items[index - 1], items[index + 1]];
    return (
      (previous?.type === "meaning" && previous.meaning.type === "dimensionAfter") ||
      (following?.type === "meaning" && following.meaning.type === "dimensionBefore")
    );
  };
  const aggregation = meanings.map((item) => item.meaning).filter((meaning) => meaning.type === "agg");
  const wantsDistinct = aggregation.some((meaning) => meaning.agg === "distinct");
  const agg = aggregation.find((meaning) => meaning.agg !== "count" && meaning.agg !== "distinct")?.agg ?? null;
  const wantsCount = aggregation.some((meaning) => meaning.agg === "count");
  const relation = has("relation");

  let measure: ColumnMeta | null = null;
  let distinctOf: ColumnMeta | null = null;
  const numbers = mentioned.filter(({ item }) => item.column.kind === "number");
  for (const entry of mentioned) {
    const { column } = entry.item;
    // Skips filler: "different values of order number".
    let before = entry.index - 1;
    while (isStop(items[before])) before -= 1;
    const previous = items[before];
    const counted = previous?.type === "meaning" && previous.meaning.type === "agg" ? previous.meaning.agg : null;
    if (counted === "distinct" || (counted === "count" && isGrouping(column) && !markedAsGroup(entry))) {
      distinctOf ??= column;
    } else if (column.kind === "date") {
      if (!has("grain") && markedAsGroup(entry)) addDimension({ column: column.name, grain: null });
    } else if (isGrouping(column)) {
      addDimension({ column: column.name, grain: null });
    } else if (column.role === "id") {
      if (markedAsGroup(entry)) addDimension({ column: column.name, grain: null });
    } else if (column.kind === "number" && directlyMarked(entry)) {
      addDimension({ column: column.name, grain: null });
    } else if (column.kind === "number" && measure === null) measure = column;
    else if (column.kind === "number" && relation) addDimension({ column: column.name, grain: null });
    else if (column.kind === "text") addDimension({ column: column.name, grain: null });
  }
  // "sıcaklık süreyi nasıl etkiliyor": the first number explains the second.
  if (relation && numbers.length >= 2 && dimensions.every((dimension) => !isGrouping(columns.find((column) => column.name === dimension.column) as ColumnMeta))) {
    const [cause, effect] = [numbers[0]?.item.column, numbers[1]?.item.column];
    if (cause && effect) {
      dimensions.length = 0;
      addDimension({ column: cause.name, grain: null });
      measure = effect;
    }
  }

  // 5. Question words stand in for a column: "en çok ne satmış", "nereden".
  if (dimensions.length === 0) {
    const kind = has("who") ? "person" : has("where") ? "place" : null;
    const wanted = kind ?? (has("what") && has("superlative") ? "item" : null);
    if (wanted) {
      // In dictionary order, so "ne satmış" prefers a product over a category.
      const column = CONCEPTS.filter((concept) => concept.kind === wanted)
        .map((concept) => columns.find((entry) => isGrouping(entry) && conceptsOf(entry).includes(concept)))
        .find((entry) => entry !== undefined);
      if (column) addDimension({ column: column.name, grain: null });
    }
  }

  // 6. Time groupings.
  if (time) {
    for (const item of meanings) {
      if (item.meaning.type !== "grain" || used.has(item)) continue;
      const index = items.indexOf(item);
      const previous = items[index - 1];
      const asked = previous?.type === "meaning" && previous.meaning.type === "dimensionAfter";
      // "yağmurlu günlerde" (on rainy days) sets the scene; it does not ask for days to be compared.
      if (!asked && /[dt][ae]$/.test(item.word) && !item.word.startsWith("kac")) continue;
      let { grain } = item.meaning;
      // "hangi gün" asks about weekdays; "günlere göre" over a short range means calendar days.
      const spanDays = ((time.max ?? 0) - (time.min ?? 0)) / DAY_MS;
      if (grain === "weekday" && !asked && spanDays <= 62) grain = "day";
      addDimension({ column: time.name, grain });
    }
    if (has("timeline") && !dimensions.some((dimension) => dimension.column === time.name)) {
      dimensions.unshift({ column: time.name, grain: null });
    }
  }

  // 7. The metric.
  const superlative = meanings.find((item) => item.meaning.type === "superlative" && !used.has(item));
  const direction = superlative?.meaning.type === "superlative" ? superlative.meaning.direction : null;
  const sales = has("sales") ? mainMeasure(columns) : null;
  let metric: Metric = { agg: "count", column: null };
  if (distinctOf) metric = { agg: "distinct", column: distinctOf.name };
  else if (wantsDistinct && dimensions[0]) {
    metric = { agg: "distinct", column: dimensions[0].column };
    dimensions.shift();
  } else if (measure) {
    const fallback = direction && dimensions.length === 0 ? (direction === "desc" ? "max" : "min") : defaultAggregation(measure);
    metric = { agg: agg ?? fallback, column: measure.name };
  } else if (sales && !wantsCount) metric = { agg: agg ?? "sum", column: sales.name };
  else if (agg && !has("rows")) {
    const main = mainMeasure(columns) ?? columns.find((column) => column.role === "measure");
    if (main) metric = { agg, column: main.name };
  } else if (agg && agg !== "sum") {
    // "ortalama sipariş": the average value of a row.
    const main = mainMeasure(columns);
    if (main) metric = { agg, column: main.name };
  }

  // 8. Everything else.
  if (has("distribution")) {
    if (dimensions.length === 0 && metric.column && metric.agg !== "distinct") {
      addDimension({ column: metric.column, grain: null });
      metric = { agg: "count", column: null };
    } else if (dimensions.length === 1) plan.transform = "share";
  }
  const transform = has("transform");
  if (transform) plan.transform = transform.transform;
  if (plan.transform === "change" || plan.transform === "cumulative") {
    if (time && !dimensions.some((dimension) => dimension.column === time.name)) dimensions.unshift({ column: time.name, grain: null });
  }
  for (const range of ranges) {
    const target = measure ?? nearestNumber(mentioned, range.at) ?? mainMeasure(columns);
    if (target) filters.push({ type: "range", column: target.name, min: range.min, max: range.max, exclusive: range.exclusive });
  }

  // A timeline belongs on the horizontal axis; the other grouping becomes the series.
  dimensions.sort((a, b) => rankOf(a, time) - rankOf(b, time));
  plan.metric = metric;
  plan.dimension = dimensions[0] ?? null;
  plan.series = dimensions[1] ?? null;
  plan.filters = filters;
  plan.sort = direction === "asc" ? "asc" : "desc";
  plan.limit = limit ?? DEFAULT_LIMIT;
  plan.chart = has("chart")?.chart ?? "auto";
  if (dimensions.length > 2) unknown.push(...dimensions.slice(2).map((dimension) => dimension.column));

  const meaningful =
    mentioned.length > 0 || byColumn.size > 0 || filters.length > 0 || dimensions.length > 0 || aggregation.length > 0 || has("rows") !== undefined || (has("sales") !== undefined && sales !== null);
  // Relative periods need an anchor; without a date column they were never added.
  if (!time && (has("period") || has("grain") || has("timeline"))) unknown.push(...meanings.filter((item) => ["period", "grain", "timeline"].includes(item.meaning.type)).map((item) => tokenize(question)[item.at]?.raw ?? ""));
  return { plan: meaningful && (anchor !== null || !period) ? plan : null, unknown: [...new Set(unknown.filter(Boolean))] };
}

function isYear(item: { value: number; token: Token }): boolean {
  return /^(19|20)\d{2}$/.test(item.token.text);
}

function nearestNumber(mentioned: readonly { item: { column: ColumnMeta }; index: number }[], at: number): ColumnMeta | null {
  const numeric = mentioned.filter(({ item }) => item.column.kind === "number");
  numeric.sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at));
  return numeric[0]?.item.column ?? null;
}

/** Timelines first, then ordered cycles such as weekday, then everything else in the order it was said. */
function rankOf(dimension: Dimension, time: ColumnMeta | null): number {
  if (!time || dimension.column !== time.name) return 2;
  return dimension.grain === "weekday" || dimension.grain === "hour" ? 1 : 0;
}
