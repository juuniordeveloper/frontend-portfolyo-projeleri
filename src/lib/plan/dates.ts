import type { Grain, PeriodUnit } from "./schema";

/** All date math is in UTC on epoch milliseconds: the engine stores plain timestamps without a zone. */
export const DAY_MS = 86_400_000;

export function utc(year: number, month: number, day = 1): number {
  return Date.UTC(year, month, day);
}

export function startOfDay(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

export function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Monday-first weekday, 1-7. */
export function isoWeekday(ms: number): number {
  return new Date(ms).getUTCDay() || 7;
}

export function startOf(ms: number, unit: PeriodUnit): number {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  switch (unit) {
    case "day":
      return startOfDay(ms);
    case "week":
      return startOfDay(ms) - (isoWeekday(ms) - 1) * DAY_MS;
    case "month":
      return utc(year, month);
    case "quarter":
      return utc(year, month - (month % 3));
    case "year":
      return utc(year, 0);
  }
}

/** Adds n units. Month-based units clamp to the end of shorter months: 31 March - 1 month = 28 February. */
export function addUnits(ms: number, unit: PeriodUnit, n: number): number {
  if (unit === "day") return ms + n * DAY_MS;
  if (unit === "week") return ms + n * 7 * DAY_MS;
  const months = unit === "month" ? n : unit === "quarter" ? n * 3 : n * 12;
  const date = new Date(ms);
  const target = new Date(utc(date.getUTCFullYear(), date.getUTCMonth() + months));
  const lastDay = new Date(utc(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return target.getTime() + (Math.min(date.getUTCDate(), lastDay) - 1) * DAY_MS + (ms - startOfDay(ms));
}

/** Half-open range [from, to) that a relative period covers. */
export function periodRange(
  anchor: number,
  period: { unit: PeriodUnit; mode: "calendar" | "rolling"; n: number },
): { from: number; to: number } {
  if (period.mode === "calendar") {
    const from = addUnits(startOf(anchor, period.unit), period.unit, period.n);
    return { from, to: addUnits(from, period.unit, 1) };
  }
  const to = startOfDay(anchor) + DAY_MS;
  return { from: addUnits(to, period.unit, -Math.max(1, Math.abs(period.n))), to };
}

const CONTINUOUS: readonly Grain[] = ["year", "quarter", "month", "week", "day"];

/** Continuous grains form a timeline; weekday and hour repeat, so they are categories in a fixed order. */
export function isContinuous(grain: Grain | null): grain is PeriodUnit {
  return grain !== null && CONTINUOUS.includes(grain);
}

export function pickGrain(from: number, to: number): PeriodUnit {
  const days = (to - from) / DAY_MS;
  if (days <= 62) return "day";
  if (days <= 190) return "week";
  if (days <= 365 * 6) return "month";
  return "year";
}
