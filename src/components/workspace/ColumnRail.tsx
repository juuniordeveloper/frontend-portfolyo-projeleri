"use client";

import type { ColumnMeta, Dataset } from "@/lib/data/types";
import { formatCount, formatDate, formatNumber } from "@/lib/format";
import { Icon } from "../Icon";
import { usePreferences } from "../Preferences";
import styles from "./ColumnRail.module.css";

/** The shape of a column at a glance: how numbers and dates spread, or how much the top values take. */
function Shape({ column, rows }: { column: ColumnMeta; rows: number }) {
  if (column.histogram.length > 0 && column.role !== "id") {
    const most = Math.max(1, ...column.histogram);
    return (
      <span className={styles.histogram} aria-hidden="true">
        {column.histogram.map((count, index) => (
          <i key={index} style={{ height: count === 0 ? 0 : `${Math.max(8, (100 * count) / most)}%` }} />
        ))}
      </span>
    );
  }
  if (column.role !== "dimension" || column.values.length === 0) return null;
  return (
    <span className={styles.shares} aria-hidden="true">
      {column.values.slice(0, 6).map(({ value, count }) => (
        <i key={value} style={{ width: `${(100 * count) / rows}%` }} />
      ))}
    </span>
  );
}

export function ColumnRail({ dataset, onAsk }: { dataset: Dataset; onAsk: (column: ColumnMeta) => void }) {
  const { t } = usePreferences();
  const detail = (column: ColumnMeta): string => {
    if (column.kind === "date" && column.min !== null && column.max !== null) {
      const month = { month: "short", year: "numeric" } as const;
      return `${formatDate(column.min, t.locale, month)} – ${formatDate(column.max, t.locale, month)}`;
    }
    if (column.role === "measure" && column.min !== null && column.max !== null) {
      return `${formatNumber(column.min, t.locale, column.unit, "short")} – ${formatNumber(column.max, t.locale, column.unit, "short")}`;
    }
    return t.workspace.distinct(formatCount(column.distinct, t.locale));
  };
  return (
    // Open on wide screens through CSS; on narrow ones it is a list to unfold.
    <details className={styles.rail}>
      <summary>
        {t.workspace.columns} <span>{dataset.columns.length}</span>
      </summary>
      <ul>
        {dataset.columns.map((column) => {
          const empty = dataset.rows > 0 ? (100 * column.nulls) / dataset.rows : 0;
          return (
            <li key={column.name}>
              <button type="button" title={t.workspace.askColumn(column.name)} onClick={() => onAsk(column)}>
                <Icon name={column.kind} size={16} />
                <strong>{column.name}</strong>
                <small>
                  {detail(column)}
                  {empty >= 0.1 && `, ${t.workspace.empty(formatNumber(empty, t.locale, null, "short"))}`}
                </small>
                <Shape column={column} rows={dataset.rows} />
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
