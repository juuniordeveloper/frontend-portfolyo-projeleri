"use client";

import type { ReactNode } from "react";
import type { ColumnMeta, Dataset } from "@/lib/data/types";
import { AGGREGATIONS, CHARTS, GRAINS, type Aggregation, type Dimension, type Grain, type Plan } from "@/lib/plan/schema";
import { defaultAggregation } from "@/lib/plan/parse";
import { usePreferences } from "../Preferences";
import styles from "./PlanEditor.module.css";

function Field({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className={styles.field}>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}

/** Every part of a question, one control each, for changing an answer without writing it again. */
export function PlanEditor({ plan, dataset, onChange }: { plan: Plan; dataset: Dataset; onChange: (plan: Plan) => void }) {
  const { t } = usePreferences();
  const { columns } = dataset;
  const counts = plan.metric.column === null;
  const metricColumn = columns.find((column) => column.name === plan.metric.column);
  // Columns are chosen by position: a name can be anything, even the word that stands for "none".
  const indexOf = (name: string | undefined) => String(columns.findIndex((column) => column.name === name));
  const groups = columns.filter((column) => column.role !== "id" && column.role !== "label");

  const dimensionFor = (value: string): Dimension | null => {
    const column = columns[Number(value)];
    return column ? { column: column.name, grain: null } : null;
  };
  const isDate = (dimension: Dimension | null) => columns.find((column) => column.name === dimension?.column)?.kind === "date";
  const dated = isDate(plan.dimension) ? "dimension" : isDate(plan.series) ? "series" : null;
  const datedColumn: ColumnMeta | undefined = dated ? columns.find((column) => column.name === plan[dated]?.column) : undefined;

  const options = (
    <>
      <option value="-1">{t.card.none}</option>
      {groups.map((column) => (
        <option key={column.name} value={indexOf(column.name)}>
          {column.name}
        </option>
      ))}
    </>
  );

  return (
    <div className={styles.editor}>
      <Field
        label={t.card.measure}
        value={counts ? "-1" : indexOf(plan.metric.column ?? undefined)}
        onChange={(value) => {
          const column = columns[Number(value)];
          const agg: Aggregation = !column ? "count" : column.kind !== "number" || column.role === "id" ? "distinct" : defaultAggregation(column);
          onChange({ ...plan, metric: { agg, column: column?.name ?? null } });
        }}
      >
        <option value="-1">{t.card.rowsMetric}</option>
        {columns
          .filter((column) => column.kind !== "boolean" && column.kind !== "date")
          .map((column) => (
            <option key={column.name} value={indexOf(column.name)}>
              {column.name}
            </option>
          ))}
      </Field>
      {!counts && (
        <Field label={t.card.how} value={plan.metric.agg} onChange={(agg) => onChange({ ...plan, metric: { ...plan.metric, agg: agg as Aggregation } })}>
          {AGGREGATIONS.filter((agg) => agg !== "count" && (agg === "distinct" || metricColumn?.kind === "number")).map((agg) => (
            <option key={agg} value={agg}>
              {t.describe.aggregations[agg]}
            </option>
          ))}
        </Field>
      )}
      <Field label={t.card.by} value={indexOf(plan.dimension?.column)} onChange={(value) => onChange({ ...plan, dimension: dimensionFor(value), series: Number(value) < 0 ? null : plan.series })}>
        {options}
      </Field>
      {dated && (
        <Field label={t.card.grain} value={plan[dated]?.grain ?? "month"} onChange={(grain) => onChange({ ...plan, [dated]: { ...plan[dated], grain: grain as Grain } })}>
          {GRAINS.filter((grain) => grain !== "hour" || datedColumn?.hasTime).map((grain) => (
            <option key={grain} value={grain}>
              {t.describe.grains[grain]}
            </option>
          ))}
        </Field>
      )}
      {plan.dimension && (
        <Field label={t.card.series} value={indexOf(plan.series?.column)} onChange={(value) => onChange({ ...plan, series: dimensionFor(value) })}>
          {options}
        </Field>
      )}
      {plan.dimension && (
        <Field label={t.card.show} value={plan.chart} onChange={(chart) => onChange({ ...plan, chart: chart as Plan["chart"] })}>
          {CHARTS.filter((chart) => chart !== "number" && (plan.series ? chart !== "bar" && chart !== "column" : chart !== "heatmap")).map((chart) => (
            <option key={chart} value={chart}>
              {t.card.charts[chart]}
            </option>
          ))}
        </Field>
      )}
    </div>
  );
}
