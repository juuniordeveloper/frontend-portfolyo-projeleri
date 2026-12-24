"use client";

import { useEffect, useRef, useState } from "react";
import type { Engine, SqlValue } from "@/lib/data/engine";
import type { ColumnMeta, Dataset } from "@/lib/data/types";
import { formatCount, formatDate, formatNumber } from "@/lib/format";
import type { Messages } from "@/lib/i18n";
import { countSql, pageSql, PAGE_ROWS, type RowOrder } from "@/lib/rows";
import type { Filter } from "@/lib/plan/schema";
import { usePreferences } from "../Preferences";
import styles from "./RowsTable.module.css";

const ROW = 34;
/** Browsers stop drawing somewhere past 16 million pixels, so long tables scroll faster than one row per row. */
const MAX_SCROLL = 10_000_000;
const EXTRA = 6;

function cellText(value: SqlValue | undefined, column: ColumnMeta, t: Messages): string {
  if (value === null || value === undefined) return "";
  if (column.kind === "boolean") return value === "true" ? t.describe.yes : t.describe.no;
  if (typeof value !== "number") return String(value);
  if (column.kind === "date") {
    return formatDate(value, t.locale, { day: "2-digit", month: "2-digit", year: "numeric", ...(column.hasTime && { hour: "2-digit", minute: "2-digit" }) });
  }
  // An order number is a name made of digits; separators would only get in the way.
  return column.role === "id" ? String(value) : formatNumber(value, t.locale, column.unit);
}

const widthOf = (column: ColumnMeta) => {
  const longest = Math.max(column.name.length + 3, ...column.values.slice(0, 20).map(({ value }) => value.length), column.kind === "date" ? (column.hasTime ? 18 : 11) : column.kind === "number" ? 11 : 0);
  return Math.min(320, Math.max(84, longest * 6.9 + 25));
};

type Page = Record<string, SqlValue>[];

export function RowsTable({ engine, dataset, filters }: { engine: Engine; dataset: Dataset; filters: readonly Filter[] }) {
  const { t } = usePreferences();
  const [order, setOrder] = useState<RowOrder | null>(null);
  const view = JSON.stringify([filters, order]);
  /** Pages belong to one view. A different sort or filter starts over. */
  const [loaded, setLoaded] = useState<{ view: string; rows: number | null; pages: Map<number, Page>; failed: boolean }>({ view, rows: null, pages: new Map(), failed: false });
  const [scroll, setScroll] = useState({ top: 0, height: 600 });
  const asked = useRef({ view, keys: new Set<string>() });
  const frame = useRef<HTMLDivElement>(null);

  const fresh = loaded.view === view;
  const rows = fresh && loaded.rows !== null ? loaded.rows : filters.length === 0 ? dataset.rows : (loaded.rows ?? dataset.rows);
  const visible = Math.max(1, Math.ceil(scroll.height / ROW));
  const height = Math.min(rows * ROW, MAX_SCROLL);
  const range = Math.max(1, height - scroll.height + ROW);
  const first = Math.max(0, Math.min(rows - visible + 1, Math.floor((scroll.top / range) * Math.max(0, rows - visible + 1))));
  const from = Math.floor(first / PAGE_ROWS);
  const to = Math.floor(Math.min(rows - 1, first + visible + EXTRA) / PAGE_ROWS);

  useEffect(() => {
    if (asked.current.view !== view) asked.current = { view, keys: new Set() };
    const { keys } = asked.current;
    const keep = (changes: { rows?: number; page?: [number, Page]; failed?: boolean }) => {
      // An answer for a sort or filter that has since changed is of no use.
      if (asked.current.view !== view) return;
      setLoaded((old) => {
        const base = old.view === view ? old : { view, rows: null, pages: new Map<number, Page>(), failed: false };
        return {
          ...base,
          rows: changes.rows ?? base.rows,
          failed: changes.failed ?? base.failed,
          pages: changes.page ? new Map(base.pages).set(...changes.page) : base.pages,
        };
      });
    };
    // A short wait skips the pages that fly by while the scrollbar is dragged.
    const timer = setTimeout(() => {
      const load = (key: string, run: () => Promise<void>) => {
        if (keys.has(key)) return;
        keys.add(key);
        run().catch(() => {
          keys.delete(key);
          keep({ failed: true });
        });
      };
      load("count", async () => keep({ rows: Number((await engine.query(countSql(dataset, filters)))[0]?.rows ?? 0) }));
      for (let page = from; page <= to; page += 1) {
        load(String(page), async () => keep({ page: [page, await engine.query(pageSql(dataset, filters, order, page))] }));
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [engine, dataset, filters, order, view, from, to]);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setScroll((old) => ({ ...old, height: node.clientHeight - ROW })));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const widths = dataset.columns.map(widthOf);
  const numbers = String(rows).length * 9 + 24;
  const shown = Array.from({ length: Math.max(0, Math.min(visible + 1, rows - first)) }, (_, index) => first + index);

  return (
    <div className={styles.wrap}>
      {filters.length > 0 && fresh && loaded.rows !== null && <p className={styles.count}>{t.table.filtered(formatCount(loaded.rows, t.locale))}</p>}
      {fresh && loaded.failed && <p role="alert">{t.table.failed}</p>}
      <div
        ref={frame}
        className={styles.frame}
        tabIndex={0}
        role="region"
        aria-label={t.table.label}
        onScroll={(event) => {
          const { scrollTop } = event.currentTarget;
          setScroll((old) => ({ ...old, top: scrollTop }));
        }}
      >
        <div className={styles.scroller} style={{ height: height + ROW, width: numbers + widths.reduce((sum, width) => sum + width, 0) }}>
          <table className={styles.table} aria-rowcount={rows + 1}>
            <colgroup>
              <col style={{ width: numbers }} />
              {widths.map((width, index) => (
                <col key={index} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr aria-rowindex={1}>
                <th scope="col">
                  <span className="visually-hidden">{t.table.row}</span>
                </th>
                {dataset.columns.map((column) => {
                  const sorted = order?.column === column.name ? order.direction : null;
                  return (
                    <th key={column.name} scope="col" data-numeric={column.kind === "number"} aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}>
                      <button
                        type="button"
                        title={t.table.sortBy(column.name)}
                        onClick={() => {
                          const start = column.kind === "text" ? "asc" : "desc";
                          const other = start === "asc" ? "desc" : "asc";
                          setOrder(sorted === null ? { column: column.name, direction: start } : sorted === start ? { column: column.name, direction: other } : null);
                          frame.current?.scrollTo({ top: 0 });
                        }}
                      >
                        <span>{column.name}</span>
                        <i aria-hidden="true">{sorted === "asc" ? "▲" : sorted === "desc" ? "▼" : ""}</i>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((index) => {
                const row = fresh ? loaded.pages.get(Math.floor(index / PAGE_ROWS))?.[index % PAGE_ROWS] : undefined;
                return (
                  <tr key={index} aria-rowindex={index + 2} data-band={Math.floor(index / 3) % 2 === 0}>
                    <td>{formatCount(index + 1, t.locale)}</td>
                    {dataset.columns.map((column, at) => {
                      const text = row ? cellText(row[`c${at}`], column, t) : "";
                      return (
                        <td key={column.name} data-numeric={column.kind === "number"} title={text.length > 30 ? text : undefined}>
                          {row ? text : <span className={styles.pending} />}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
