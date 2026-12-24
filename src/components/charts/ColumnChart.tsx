"use client";

import { scaleLinear } from "d3-scale";
import { useState } from "react";
import type { Point } from "@/lib/answer";
import { axisTitle, keyLabel } from "@/lib/describe";
import { formatNumber } from "@/lib/format";
import { Frame, labelStep, rowsNote, shortValue, Tooltip, useWidth, valueText, type ChartProps, type Tip } from "./shared";
import styles from "./charts.module.css";

const HEIGHT = 240;
const TOP = 22;
const BOTTOM = 26;
const MAX_BAR = 48;

/** Columns for things that come in a fixed order: hours, weekdays, bins and small whole numbers. */
export function ColumnChart({ answer, t, selected = [], onPick }: ChartProps) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const { points, axis } = answer;
  const binned = axis?.kind === "bin";

  // A bin nobody falls into still takes up its place on the axis.
  const step = axis?.step ?? 0;
  const first = points[0]?.k;
  const last = points.at(-1)?.k;
  const slots: Point[] =
    binned && typeof first === "number" && typeof last === "number" && step > 0
      ? Array.from({ length: Math.min(200, Math.round((last - first) / step) + 1) }, (_, index) => {
          const k = first + index * step;
          return points.find((point) => Math.abs((point.k as number) - k) < step / 2) ?? { k, s: null, v: answer.total === null ? null : 0, n: 0 };
        })
      : points;

  const values = slots.map((point) => point.v ?? 0);
  const y = scaleLinear([Math.min(0, ...values), Math.max(0, ...values) || 1], [HEIGHT - BOTTOM, TOP]).nice(4);
  const ticks = y.ticks(4);
  const tickText = ticks.map((tick) => formatNumber(tick, t.locale, answer.unit, "short"));
  const left = Math.max(...tickText.map((text) => text.length)) * 7 + 10;
  const band = Math.max(1, (width - left) / Math.max(1, slots.length));
  const bar = binned ? Math.max(1, band - 2) : Math.min(MAX_BAR, band * 0.72);
  const labels = slots.map((point) => keyLabel(point.k, axis, t, "short"));
  const every = labelStep(Math.max(...labels.map((label) => label.length), 1) * 7 + 10, band, axis?.grain === "hour");
  const top = values.indexOf(Math.max(...values));
  
  const point = active === null ? undefined : slots[active];
  const tip: Tip | null =
    point && active !== null
      ? {
          x: left + (active + 0.5) * band,
          y: y(Math.max(0, point.v ?? 0)),
          title: keyLabel(point.k, axis, t),
          rows: [{ label: "", value: valueText(point.v, answer, t) }, ...rowsNote(point, answer, t)],
        }
      : null;

  return (
    <Frame label={axisTitle(answer.plan, t)}>
      <div ref={ref} style={{ minHeight: HEIGHT }}>
        {width > 0 && (
          <svg
            className={styles.svg}
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={axisTitle(answer.plan, t)}
            tabIndex={0}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (move === 0) return;
              event.preventDefault();
              setActive((old) => Math.min(slots.length - 1, Math.max(0, old === null ? (move > 0 ? 0 : slots.length - 1) : old + move)));
            }}
          >
            {ticks.map((tick, index) => (
              <g key={tick}>
                <line className={tick === 0 ? styles.axis : styles.grid} x1={left} x2={width} y1={y(tick)} y2={y(tick)} />
                <text className={styles.tick} x={left - 8} y={y(tick)} textAnchor="end" dominantBaseline="central">
                  {tickText[index]}
                </text>
              </g>
            ))}
            {slots.map((slot, index) => {
              const x = left + index * band + (band - bar) / 2;
              const y0 = y(0);
              const y1 = y(slot.v ?? 0);
              const r = Math.min(4, Math.abs(y0 - y1), bar / 2);
              const s = y1 <= y0 ? 1 : -1;
              const picked = selected.includes(slot.k);
              return (
                <g key={String(slot.k)} className={onPick ? styles.pickable : active === index ? styles.hovered : undefined} onPointerMove={() => setActive(index)} onClick={onPick ? () => onPick(slot.k) : undefined}>
                  <rect className={styles.hit} x={left + index * band} y={0} width={band} height={HEIGHT - BOTTOM} />
                  {slot.v !== null && slot.v !== 0 && (
                    <path
                      className={`${styles.mark} ${selected.length > 0 && !picked ? styles.dim : ""}`}
                      d={`M${x},${y0}V${y1 + s * r}Q${x},${y1} ${x + r},${y1}H${x + bar - r}Q${x + bar},${y1} ${x + bar},${y1 + s * r}V${y0}Z`}
                    />
                  )}
                  {index === top && slot.v !== null && (
                    <text className={styles.value} x={Math.min(width - 24, Math.max(left + 24, x + bar / 2))} y={y1 - 8} textAnchor="middle">
                      {shortValue(slot.v, answer, t)}
                    </text>
                  )}
                  {index % every === 0 && (
                    <text className={styles.tick} x={binned ? left + index * band : left + (index + 0.5) * band} y={HEIGHT - 8} textAnchor={binned && index > 0 ? "middle" : binned ? "start" : "middle"}>
                      {labels[index]}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <Tooltip tip={tip} width={width} />
    </Frame>
  );
}
