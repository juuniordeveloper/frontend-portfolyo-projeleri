import type { Unit } from "./data/types";

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T {
  const existing = cache.get(key) as T | undefined;
  if (existing) return existing;
  const created = make();
  cache.set(key, created);
  return created;
}

/** full: every digit that matters. short: for headlines, axis ticks and labels, such as 48,2 Mn. */
export type Precision = "full" | "short";

export function formatNumber(value: number, locale: string, unit: Unit | null, precision: Precision = "full"): string {
  const size = Math.abs(value);
  const compact = precision === "short" && size >= 10_000;
  const digits = compact ? (size >= 100_000_000 || (size >= 100_000 && size < 1_000_000) ? 0 : 1) : size >= 1000 ? (precision === "short" ? 0 : 2) : size >= 100 ? 1 : 2;
  const formatter = cached(`n|${locale}|${unit}|${compact}|${digits}`, () => {
    const options: Intl.NumberFormatOptions = {
      maximumFractionDigits: digits,
      minimumFractionDigits: 0,
      ...(compact ? { notation: "compact", compactDisplay: "short" } : {}),
    };
    if (unit === "percent") return new Intl.NumberFormat(locale, { ...options, style: "percent", maximumFractionDigits: Math.min(1, digits) });
    if (unit) return new Intl.NumberFormat(locale, { ...options, style: "currency", currency: unit, currencyDisplay: "narrowSymbol" });
    return new Intl.NumberFormat(locale, options);
  });
  return (formatter as Intl.NumberFormat).format(unit === "percent" ? value / 100 : value);
}

export function formatCount(value: number, locale: string): string {
  return cached(`c|${locale}`, () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })).format(value);
}

/** Dates are stored without a zone, so they are always shown in UTC: the same day the file says. */
export function formatDate(ms: number, locale: string, options: Intl.DateTimeFormatOptions): string {
  return cached(`d|${locale}|${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })).format(ms);
}

export const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
