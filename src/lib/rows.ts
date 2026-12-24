import type { Dataset } from "./data/types";
import { filterSql, quoteName, TABLE } from "./plan/compile";
import type { Filter } from "./plan/schema";

export const PAGE_ROWS = 100;

export interface RowOrder {
  column: string;
  direction: "asc" | "desc";
}

const whereSql = ({ columns, anchor }: Pick<Dataset, "columns" | "anchor">, filters: readonly Filter[]) =>
  filters.length === 0 ? "" : ` WHERE ${filters.map((filter) => filterSql(filter, columns, anchor)).join(" AND ")}`;

export function countSql(dataset: Pick<Dataset, "columns" | "anchor">, filters: readonly Filter[]): string {
  return `SELECT count(*)::DOUBLE AS rows FROM ${TABLE}${whereSql(dataset, filters)}`;
}

/** One page of the raw table. Cells come back as c0, c1, … so that column names cannot collide. */
export function pageSql(dataset: Pick<Dataset, "columns" | "anchor">, filters: readonly Filter[], order: RowOrder | null, page: number): string {
  const cells = dataset.columns.map((column, index) => {
    const name = quoteName(column.name);
    const value = column.kind === "date" ? `epoch_ms(${name}::TIMESTAMP)::DOUBLE` : column.kind === "number" ? `${name}::DOUBLE` : `${name}::VARCHAR`;
    return `${value} AS c${index}`;
  });
  const sort = order && dataset.columns.some((column) => column.name === order.column) ? `${quoteName(order.column)} ${order.direction === "asc" ? "ASC" : "DESC"} NULLS LAST, ` : "";
  // The row number settles ties; without it the same row could turn up on two pages.
  return `SELECT ${cells.join(", ")} FROM ${TABLE}${whereSql(dataset, filters)} ORDER BY ${sort}rowid LIMIT ${PAGE_ROWS} OFFSET ${Math.max(0, Math.floor(page)) * PAGE_ROWS}`;
}
