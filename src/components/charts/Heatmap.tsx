"use client";

import { useState } from "react";
import type { Key, Point } from "@/lib/answer";
import { axisTitle, keyLabel } from "@/lib/describe";
import { Frame, labelStep, rowsNote, shortValue, Tooltip, useWidth, valueText, type ChartProps } from "./shared";
import styles from "./charts.module.css";

const BOTTOM = 26;
const CHAR = 6.8;

export function Heatmap({ answer, t }: ChartProps) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<Point | null>(null);
  const { points, axis, seriesAxis } = answer;

  const rows = [...new Set(points.map((point) => point.k))];
  const seen: Key[] = [...new Set(points.map((point) => point.s))];
  const columns = seriesAxis?.kind === "category" ? seen : [...seen].sort((a, b) => Number(a) - Number(b));
  const cells = new Map(points.map((point) => [`${point.k}\u0000${point.s}`, point]));
  const values = points.map((point) => point.v ?? 0);
  const min = Math.min(...values);
  const max = Math.max(...values);

  const rowLabels = rows.map((row) => keyLabel(row, axis, t, axis?.kind === "time" ? "short" : "long"));
  const columnLabels = columns.map((column) => keyLabel(column, seriesAxis, t, "short"));
  const left = Math.min(width * 0.3, Math.max(...rowLabels.map((label) => label.length)) * CHAR + 12);
  const cellWidth = Math.max(4, (width - left) / Math.max(1, columns.length));
  const cellHeight = rows.length > 16 ? 20 : rows.length > 8 ? 28 : 36;
  const height = rows.length * cellHeight + BOTTOM;
  const longest = Math.max(...columnLabels.map((label) => label.length));
  // Names are shortened when they are close to fitting, and otherwise only every few are shown.
  const fits = Math.floor((cellWidth - 4) / CHAR);
  const clip = seriesAxis?.kind === "category" && fits >= 4;
  const every = clip ? 1 : labelStep(longest * CHAR + 8, cellWidth, seriesAxis?.grain === "hour");
  const shorten = (label: string, limit: number) => (label.length <= limit ? label : `${label.slice(0, Math.max(1, limit - 1))}…`);

  return (
    <Frame label={axisTitle(answer.plan, t)}>
      <div ref={ref} style={{ minHeight: height }}>
        {width > 0 && (
          <svg className={styles.svg} width={width} height={height} role="img" aria-label={axisTitle(answer.plan, t)} onPointerLeave={() => setActive(null)}>
            {rows.map((row, rowIndex) => (
              <g key={String(row)}>
                <text className={styles.tick} x={left - 8} y={(rowIndex + 0.5) * cellHeight} textAnchor="end" dominantBaseline="central">
                  {shorten(rowLabels[rowIndex] ?? "", Math.floor((left - 8) / CHAR))}
                </text>
                {columns.map((column, columnIndex) => {
                  const point = cells.get(`${row}\u0000${column}`);
                  const share = point?.v == null ? null : max === min ? 1 : (point.v - min) / (max - min);
                  return (
                    <rect
                      key={String(column)}
                      x={left + columnIndex * cellWidth + 1}
                      y={rowIndex * cellHeight + 1}
                      width={Math.max(1, cellWidth - 2)}
                      height={cellHeight - 2}
                      rx={2}
                      style={{
                        fill: share === null ? "var(--grid)" : `color-mix(in oklab, var(--heat-high) ${(share * 100).toFixed(1)}%, var(--heat-low))`,
                        stroke: active && active === point ? "var(--ink)" : "none",
                        strokeWidth: 2,
                      }}
                      onPointerMove={() => setActive(point ?? null)}
                    />
                  );
                })}
              </g>
            ))}
            {columnLabels.map((label, index) =>
              index % every === 0 ? (
                <text key={index} className={styles.tick} x={left + (index + 0.5) * cellWidth} y={height - 8} textAnchor="middle">
                  {clip ? shorten(label, fits) : label}
                </text>
              ) : null,
            )}
          </svg>
        )}
      </div>
      <div className={styles.scale} aria-hidden="true">
        {shortValue(min, answer, t)}
        <i />
        {shortValue(max, answer, t)}
      </div>
      <Tooltip
        width={width}
        tip={
          active && {
            x: left + (columns.indexOf(active.s) + 0.5) * cellWidth,
            y: rows.indexOf(active.k) * cellHeight,
            title: `${keyLabel(active.k, axis, t)}, ${keyLabel(active.s, seriesAxis, t)}`,
            rows: [{ label: "", value: valueText(active.v, answer, t) }, ...rowsNote(active, answer, t)],
          }
        }
      />
    </Frame>
  );
}
