export type ColumnKind = "number" | "date" | "text" | "boolean";

/**
 * What a column is good for. A "measure" can be added up, an "id" only counted;
 * a "label" is a text column with too many values to group by usefully.
 */
export type ColumnRole = "measure" | "dimension" | "time" | "id" | "label";

export type Unit = "TRY" | "USD" | "EUR" | "GBP" | "percent";

export interface ColumnMeta {
  name: string;
  kind: ColumnKind;
  role: ColumnRole;
  unit: Unit | null;
  /** Date columns: true when the values carry a time of day. */
  hasTime: boolean;
  /** Number columns: true when every value is whole. */
  integer: boolean;
  distinct: number;
  nulls: number;
  /** Numbers as they are, dates as epoch milliseconds. */
  min: number | null;
  max: number | null;
  /** Text columns: most frequent values first. Never leaves the browser. */
  values: { value: string; count: number }[];
  /** Number and date columns: row counts in equal-width bins. */
  histogram: number[];
}

export type ImportNote =
  | { type: "encoding"; encoding: string }
  | { type: "unreadable"; column: string; count: number }
  | { type: "skippedRows"; count: number }
  | { type: "sheet"; sheet: string; others: number }
  | { type: "decimalComma" }
  | { type: "generatedHeader" };

export type SampleId = "orders" | "rides";

export interface Dataset {
  id: string;
  name: string;
  rows: number;
  columns: ColumnMeta[];
  /**
   * "Today" for relative periods such as "last month": the real date, or the last date in the
   * file when the file ends earlier. Epoch milliseconds at UTC midnight.
   */
  anchor: number | null;
  notes: ImportNote[];
  sample: SampleId | null;
  loadMs: number;
}
