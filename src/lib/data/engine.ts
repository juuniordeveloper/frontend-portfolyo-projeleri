export type SqlValue = string | number | boolean | null;
export type Row = Record<string, SqlValue>;

/** What the rest of the app needs from a database. The browser and the tests each provide one. */
export interface Engine {
  query(sql: string): Promise<Row[]>;
  registerText(name: string, text: string): Promise<void>;
  registerFile(name: string, file: File): Promise<void>;
  drop(name: string): Promise<void>;
}

/** Arrow hands back 64-bit integers as bigint. Counts never get near 2^53, so plain numbers are safe. */
export function plainValue(value: unknown): SqlValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number") return Number.isNaN(value) ? null : value;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.getTime();
  return String(value);
}
