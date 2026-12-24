"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Answer, Key, Point } from "@/lib/answer";
import { formatCount, formatNumber } from "@/lib/format";
import type { Messages } from "@/lib/i18n";
import styles from "./charts.module.css";

export interface ChartProps {
  answer: Answer;
  t: Messages;
  /** Groups the board is currently filtered to. The rest step back. */
  selected?: readonly Key[];
  onPick?: (key: Key) => void;
}

/** Charts are drawn at their real pixel size, so text and strokes never stretch. */
export function useWidth(): [ref: (node: HTMLElement | null) => void, width: number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!node) return;
    setWidth(Math.floor(node.clientWidth));
    observer.current = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.current.observe(node);
  }, []);
  return [ref, width];
}

export interface TipRow {
  label: string;
  value: string;
  color?: string;
}

export interface Tip {
  x: number;
  y: number;
  title: string;
  rows: TipRow[];
}

/** Follows the mark, and moves to its other side near an edge instead of leaving the card. */
export function Tooltip({ tip, width }: { tip: Tip | null; width: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (node) setSize((old) => (old.width === node.offsetWidth && old.height === node.offsetHeight ? old : { width: node.offsetWidth, height: node.offsetHeight }));
  }, [tip]);
  if (!tip) return null;
  const left = Math.max(0, Math.min(width - size.width, tip.x - size.width / 2));
  const above = tip.y - size.height - 12;
  return (
    <div ref={ref} className={styles.tip} style={{ left, top: above < -150 ? tip.y + 16 : above }} role="status">
      <strong>{tip.title}</strong>
      {tip.rows.map((row, index) => (
        <span key={index} className={styles.tipRow}>
          {row.color && <i style={{ background: row.color }} />}
          {row.value && <b>{row.value}</b>}
          {row.label && <span>{row.label}</span>}
        </span>
      ))}
    </div>
  );
}

/** How many labels to skip on an axis. Hours are skipped in steps people count in: 3, 4 or 6. */
export function labelStep(needed: number, room: number, isHours: boolean): number {
  const step = Math.max(1, Math.ceil(needed / Math.max(1, room)));
  return isHours ? ([1, 2, 3, 4, 6].find((nice) => nice >= step) ?? 12) : step;
}

export const seriesColor = (index: number) => `var(--series-${(index % 6) + 1})`;

export function valueText(value: number | null, answer: Answer, t: Messages): string {
  return value === null ? "–" : formatNumber(value, t.locale, answer.unit);
}

export function shortValue(value: number | null, answer: Answer, t: Messages): string {
  return value === null ? "–" : formatNumber(value, t.locale, answer.unit, "short");
}

/** The number of rows behind a value, left out when the value already is that number. */
export function rowsNote(point: Point, answer: Answer, t: Messages): TipRow[] {
  const isCount = answer.plan.metric.agg === "count" && answer.plan.transform === "none";
  return isCount ? [] : [{ label: t.workspace.rows(formatCount(point.n, t.locale)), value: "" }];
}

export function Frame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure className={styles.frame} aria-label={label}>
      {children}
    </figure>
  );
}
