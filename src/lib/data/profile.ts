import { fold } from "@/lib/text";
import { quoteName, TABLE } from "@/lib/plan/compile";
import { DAY_MS, startOfDay } from "@/lib/plan/dates";
import type { Engine } from "./engine";
import type { ColumnKind, ColumnMeta, ColumnRole, Unit } from "./types";

const BINS = 24;
/** Above this, a text column is treated as free text or an identifier instead of a grouping. */
const MAX_GROUPS = 2000;
const MAX_VALUES = 500;
const EXACT_DISTINCT_ROWS = 2_000_000;

export interface ProfileInput {
  name: string;
  kind: ColumnKind;
  unit: Unit | null;
}

const ID_NAME = /(?:^|[\s_\-./])(?:id|no|kod|kodu|code|uuid|guid|numara|numarasi|number|sku|barkod|barcode|tc|vkn)$/;
const CALENDAR_NAME = /(?:^|\s)(?:yil|year|ay|month|hafta|week|gun|day|saat|hour|ceyrek|quarter)$/;

export function roleOf(column: Omit<ColumnMeta, "role" | "values" | "histogram">, rows: number, first: boolean): ColumnRole {
  const name = fold(column.name).replace(/([a-z])_/g, "$1 ");
  // camelCase and glued ids: orderId, SiparisNo.
  const idName = ID_NAME.test(name) || /[a-z](?:Id|ID|No|Kodu?)$/.test(column.name);
  const unique = column.distinct === rows - column.nulls && rows > 1;
  switch (column.kind) {
    case "date":
      return "time";
    case "boolean":
      return "dimension";
    case "number": {
      if (!column.integer || column.unit) return "measure";
      if (CALENDAR_NAME.test(name)) return "dimension";
      // Row numbers stand in the first column. Elsewhere an unbroken run is a coincidence.
      const numbered = first && unique && rows > 20 && column.max !== null && column.min !== null && column.max - column.min === rows - 1;
      return numbered || (idName && column.distinct > 1) ? "id" : "measure";
    }
    case "text":
      if (idName && column.distinct > 50) return "id";
      if (column.distinct > MAX_GROUPS || (unique && rows > 1000)) return "label";
      return "dimension";
  }
}

export async function profileTable(engine: Engine, columns: readonly ProfileInput[]): Promise<{ rows: number; columns: ColumnMeta[] }> {
  const [{ rows = 0 } = {}] = await engine.query(`SELECT count(*)::DOUBLE AS rows FROM ${TABLE}`);
  const rowCount = Number(rows);
  const distinct = rowCount > EXACT_DISTINCT_ROWS ? "approx_count_distinct" : "count";
  const parts = columns.flatMap(({ name, kind }, index) => {
    const column = quoteName(name);
    const counted = distinct === "count" ? `count(DISTINCT ${column})` : `approx_count_distinct(${column})`;
    const base = [`${counted}::DOUBLE AS d${index}`, `count(${column})::DOUBLE AS c${index}`];
    if (kind === "number") {
      base.push(
        `min(${column})::DOUBLE AS lo${index}`,
        `max(${column})::DOUBLE AS hi${index}`,
        `bool_and(${column} = floor(${column})) AS whole${index}`,
      );
    }
    if (kind === "date") {
      base.push(
        `epoch_ms(min(${column}))::DOUBLE AS lo${index}`,
        `epoch_ms(max(${column}))::DOUBLE AS hi${index}`,
        `bool_or(${column} <> date_trunc('day', ${column})) AS time${index}`,
      );
    }
    return base;
  });
  const [stats = {}] = await engine.query(`SELECT ${parts.join(", ")} FROM ${TABLE}`);

  const result: ColumnMeta[] = [];
  for (const [index, { name, kind, unit }] of columns.entries()) {
    const base = {
      name,
      kind,
      unit,
      hasTime: stats[`time${index}`] === true,
      integer: stats[`whole${index}`] === true,
      distinct: Number(stats[`d${index}`] ?? 0),
      nulls: rowCount - Number(stats[`c${index}`] ?? 0),
      min: (stats[`lo${index}`] as number | null | undefined) ?? null,
      max: (stats[`hi${index}`] as number | null | undefined) ?? null,
    };
    const role = roleOf(base, rowCount, index === 0);
    result.push({
      ...base,
      role,
      values: kind === "text" && role === "dimension" ? await topValues(engine, name) : [],
      histogram: base.min !== null && base.max !== null ? await histogram(engine, name, kind, base.min, base.max) : [],
    });
  }
  return { rows: rowCount, columns: result };
}

async function topValues(engine: Engine, name: string): Promise<ColumnMeta["values"]> {
  const column = quoteName(name);
  const rows = await engine.query(
    `SELECT ${column} AS value, count(*)::DOUBLE AS count FROM ${TABLE} WHERE ${column} IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${MAX_VALUES}`,
  );
  return rows.map((row) => ({ value: String(row.value), count: Number(row.count) }));
}

async function histogram(engine: Engine, name: string, kind: ColumnKind, min: number, max: number): Promise<number[]> {
  const bins = Array.from({ length: BINS }, () => 0);
  if (!(max > min)) return bins;
  const value = kind === "date" ? `epoch_ms(${quoteName(name)})::DOUBLE` : quoteName(name);
  const rows = await engine.query(
    `SELECT least(${BINS - 1}, floor((${value} - ${min}) / ${max - min} * ${BINS}))::DOUBLE AS bin, count(*)::DOUBLE AS count FROM ${TABLE} WHERE ${quoteName(name)} IS NOT NULL GROUP BY 1`,
  );
  for (const row of rows) bins[Number(row.bin)] = Number(row.count);
  return bins;
}

/** The later of today and the end of the file would show empty periods, so the earlier one wins. */
export function anchorFor(columns: readonly ColumnMeta[], today: number): number | null {
  const last = columns.find((column) => column.role === "time" && column.max !== null)?.max;
  if (last === undefined || last === null) return null;
  // A file ending yesterday still means "today" when it says "this month".
  return startOfDay(last) + 7 * DAY_MS >= startOfDay(today) ? startOfDay(today) : startOfDay(last);
}
