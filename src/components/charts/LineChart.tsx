"use client";

import { scaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import { useState } from "react";
import type { Key, Point } from "@/lib/answer";
import { axisTitle, keyLabel } from "@/lib/describe";
import { formatNumber } from "@/lib/format";
import { Frame, rowsNote, seriesColor, Tooltip, useWidth, valueText, type ChartProps, type Tip } from "./shared";
import styles from "./charts.module.css";

const HEIGHT = 250;
const TOP = 14;
const BOTTOM = 28;

export function LineChart({ answer, t, selected = [] }: ChartProps) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const { points, axis, seriesAxis } = answer;

  const keys = [...new Set(points.map((point) => point.k as number))];
  const names: Key[] = [...new Set(points.map((point) => point.s))];
  const byName = new Map<Key, Map<number, Point>>(names.map((name) => [name, new Map()]));
  for (const point of points) byName.get(point.s)?.set(point.k as number, point);
  const series = names.map((name, index) => ({
    name,
    label: keyLabel(name, seriesAxis, t),
    color: seriesColor(index),
    points: keys.map((k) => byName.get(name)?.get(k) ?? { k, s: name, v: null, n: 0 }),
  }));

  const values = points.map((point) => point.v ?? 0);
  // Lines start at zero unless the values can go below it, so small wiggles do not look like cliffs.
  const y = scaleLinear([Math.min(0, ...values), Math.max(0, ...values) || 1], [HEIGHT - BOTTOM, TOP]).nice(4);
  const ticks = y.ticks(4);
  const tickText = ticks.map((tick) => formatNumber(tick, t.locale, answer.unit, "short"));
  const left = Math.max(...tickText.map((text) => text.length)) * 7 + 12;
  const right = 10;
  const x = scaleLinear([0, Math.max(1, keys.length - 1)], [left, Math.max(left + 1, width - right)]);
  const at = (index: number) => (keys.length === 1 ? (left + width) / 2 : x(index));

  const labels = keys.map((k) => keyLabel(k, axis, t, "short"));
  const room = Math.max(...labels.map((label) => label.length), 1) * 7 + 18;
  const every = Math.max(1, Math.ceil(room / Math.max(1, (width - left) / Math.max(1, keys.length - 1))));
  const lastIndex = keys.length - 1;
  // The unfinished period is drawn faintly: its drop is only the calendar.
  const solidEnd = answer.partial && keys.length > 2 ? lastIndex - 1 : lastIndex;

  const path = line<Point>((_, index) => at(index), (point) => y(point.v ?? 0)).defined((point) => point.v !== null);
  const wash = area<Point>((_, index) => at(index), y(0), (point) => y(point.v ?? 0)).defined((point) => point.v !== null);

  const tip: Tip | null =
    active === null
      ? null
      : {
          x: at(active),
          y: Math.min(...series.map((entry) => y(entry.points[active]?.v ?? 0))),
          title: keyLabel(keys[active] ?? null, axis, t),
          rows: [
            ...series
              .map((entry) => ({ entry, value: entry.points[active]?.v ?? null }))
              .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
              .map(({ entry, value }) => ({
                label: names.length > 1 ? entry.label : "",
                value: valueText(value, answer, t),
                ...(names.length > 1 && { color: entry.color }),
              })),
            ...(names.length === 1 && series[0]?.points[active] ? rowsNote(series[0].points[active], answer, t) : []),
          ],
        };

  return (
    <Frame label={axisTitle(answer.plan, t)}>
      {names.length > 1 && (
        <ul className={styles.legend}>
          {series.map((entry) => (
            <li key={String(entry.name)}>
              <i style={{ background: entry.color }} />
              {entry.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={ref} style={{ minHeight: HEIGHT }}>
        {width > 0 && (
          <svg
            className={styles.svg}
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={axisTitle(answer.plan, t)}
            tabIndex={0}
            onPointerMove={(event) => {
              const position = event.clientX - event.currentTarget.getBoundingClientRect().left;
              setActive(Math.min(lastIndex, Math.max(0, Math.round(x.invert(position)))));
            }}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (move === 0) return;
              event.preventDefault();
              setActive((old) => Math.min(lastIndex, Math.max(0, old === null ? (move > 0 ? 0 : lastIndex) : old + move)));
            }}
          >
            <rect className={styles.hit} width={width} height={HEIGHT} />
            {ticks.map((tick, index) => (
              <g key={tick}>
                <line className={tick === 0 ? styles.axis : styles.grid} x1={left} x2={width} y1={y(tick)} y2={y(tick)} />
                <text className={styles.tick} x={left - 8} y={y(tick)} textAnchor="end" dominantBaseline="central">
                  {tickText[index]}
                </text>
              </g>
            ))}
            {labels.map((label, index) =>
              // Counted from the right, so the latest period always has its label.
              (lastIndex - index) % every === 0 && at(index) - left > room / 3 - 8 ? (
                <text key={index} className={styles.tick} x={Math.min(at(index), width - (label.length * 6.4) / 2)} y={HEIGHT - 8} textAnchor="middle">
                  {label}
                </text>
              ) : null,
            )}
            {series.length === 1 && series[0] && <path className={styles.wash} d={wash(series[0].points.slice(0, solidEnd + 1)) ?? ""} />}
            {series.map((entry) => {
              const faded = selected.length > 0 && !selected.includes(entry.name);
              return (
                <g key={String(entry.name)} style={{ stroke: entry.color }} opacity={faded ? 0.25 : 1}>
                  <path className={styles.line} d={path(entry.points.slice(0, solidEnd + 1)) ?? ""} />
                  {solidEnd < lastIndex && (
                    <path className={`${styles.line} ${styles.unfinished}`} d={`M${at(solidEnd)},${y(entry.points[solidEnd]?.v ?? 0)}L${at(lastIndex)},${y(entry.points[lastIndex]?.v ?? 0)}`} />
                  )}
                </g>
              );
            })}
            {active !== null && <line className={styles.cross} x1={at(active)} x2={at(active)} y1={TOP} y2={HEIGHT - BOTTOM} />}
            {series.map((entry) => {
              const index = active ?? (keys.length === 1 || series.length === 1 ? solidEnd : null);
              const point = index === null ? undefined : entry.points[index];
              return index !== null && point && point.v !== null ? (
                <circle key={String(entry.name)} className={styles.dot} cx={at(index)} cy={y(point.v)} r={5} style={{ fill: entry.color }} />
              ) : null;
            })}
          </svg>
        )}
      </div>
      <Tooltip tip={tip} width={width} />
    </Frame>
  );
}
