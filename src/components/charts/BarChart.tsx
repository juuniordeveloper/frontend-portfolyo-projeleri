"use client";

import { useState } from "react";
import { keyLabel, axisTitle } from "@/lib/describe";
import { Frame, rowsNote, shortValue, Tooltip, useWidth, valueText, type ChartProps, type Tip } from "./shared";
import styles from "./charts.module.css";

const ROW = 32;
const BAR = 18;
const CHAR = 7.1;

/** A bar with a square end on the baseline and a rounded end at the value. */
function barPath(x0: number, x1: number, y: number): string {
  const r = Math.min(4, Math.abs(x1 - x0));
  const s = x1 >= x0 ? 1 : -1;
  return `M${x0},${y}H${x1 - s * r}Q${x1},${y} ${x1},${y + r}V${y + BAR - r}Q${x1},${y + BAR} ${x1 - s * r},${y + BAR}H${x0}Z`;
}

const clip = (text: string, room: number) => {
  const fits = Math.floor(room / CHAR);
  return text.length <= fits ? text : `${text.slice(0, Math.max(1, fits - 1)).trimEnd()}…`;
};

export function BarChart({ answer, t, selected = [], onPick }: ChartProps) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip | null>(null);
  const { points, axis } = answer;

  const labels = points.map((point) => keyLabel(point.k, axis, t));
  const values = points.map((point) => point.v ?? 0);
  const texts = points.map((point) => shortValue(point.v, answer, t));
  const labelWidth = Math.min(Math.max(...labels.map((label) => label.length), 0) * CHAR + 16, width * 0.4);
  const valueWidth = Math.max(...texts.map((text) => text.length), 0) * 7.6 + 10;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const left = labelWidth + (min < 0 ? valueWidth : 0);
  const room = Math.max(10, width - left - valueWidth);
  const x = (value: number) => left + ((value - min) / (max - min || 1)) * room;
  const height = points.length * ROW;

  return (
    <Frame label={axisTitle(answer.plan, t)}>
      <div ref={ref} style={{ minHeight: height }}>
        {width > 0 && (
          <svg className={styles.svg} width={width} height={height} role={onPick ? "group" : "img"} aria-label={axisTitle(answer.plan, t)} onPointerLeave={() => setTip(null)}>
            {points.map((point, index) => {
              const label = labels[index] ?? "";
              const picked = selected.includes(point.k);
              const y = index * ROW + (ROW - BAR) / 2;
              const end = x(point.v ?? 0);
              const show = () =>
                setTip({ x: (x(0) + end) / 2, y, title: label, rows: [{ label: "", value: valueText(point.v, answer, t) }, ...rowsNote(point, answer, t)] });
              const shownLabel = clip(label, labelWidth - 14);
              return (
                <g
                  key={String(point.k)}
                  className={onPick ? styles.pickable : undefined}
                  {...(onPick && {
                    role: "button",
                    tabIndex: 0,
                    "aria-pressed": picked,
                    // Starts with what is written on the bar, so that saying it out loud finds the button.
                    "aria-label": t.card.filterBy(`${label} ${texts[index]}`),
                    onClick: () => onPick(point.k),
                    onKeyDown: (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onPick(point.k);
                      }
                    },
                    onFocus: show,
                    onBlur: () => setTip(null),
                  })}
                  onPointerMove={show}
                >
                  <rect className={styles.hit} x={1} y={index * ROW + 1} width={width - 2} height={ROW - 2} rx={3} />
                  {picked && <rect className={styles.picked} x={0} y={index * ROW + 5} width={shownLabel.length * CHAR + 10} height={ROW - 10} rx={2} />}
                  <text className={`${styles.name} ${picked ? styles.pickedName : ""}`} x={5} y={index * ROW + ROW / 2} dominantBaseline="central">
                    {shownLabel}
                  </text>{" "}
                  <path className={`${styles.mark} ${selected.length > 0 && !picked ? styles.dim : ""}`} d={barPath(x(0), Math.max(end, end >= x(0) ? x(0) + 1 : end), y)} />
                  <text className={styles.value} x={end + (end >= x(0) ? 7 : -7)} y={index * ROW + ROW / 2} dominantBaseline="central" textAnchor={end >= x(0) ? "start" : "end"}>
                    {texts[index]}
                  </text>
                </g>
              );
            })}
            <line className={styles.axis} x1={x(0) + 0.5} x2={x(0) + 0.5} y1={0} y2={height} />
          </svg>
        )}
      </div>
      <Tooltip tip={tip} width={width} />
    </Frame>
  );
}
