import type { Answer } from "@/lib/answer";
import { dimensionLabel, keyLabel, metricLabel } from "@/lib/describe";
import { formatCount } from "@/lib/format";
import type { Messages } from "@/lib/i18n";
import { valueText } from "./shared";
import styles from "./charts.module.css";

/** The same numbers as the chart, for reading exactly and for screen readers. */
export function ResultTable({ answer, t }: { answer: Answer; t: Messages }) {
  const { plan, points, axis, seriesAxis } = answer;
  const countsRows = plan.metric.agg === "count" && plan.transform === "none";
  return (
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={metricLabel(plan.metric, plan.transform, t)}>
      <table className={styles.table}>
        <thead>
          <tr>
            {plan.dimension && <th scope="col">{dimensionLabel(plan.dimension, t)}</th>}
            {plan.series && <th scope="col">{dimensionLabel(plan.series, t)}</th>}
            <th scope="col" className={styles.numeric}>
              {metricLabel(plan.metric, plan.transform, t)}
            </th>
            {!countsRows && (
              <th scope="col" className={styles.numeric}>
                {t.describe.count}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {points.map((point, index) => (
            <tr key={index}>
              {plan.dimension && <td>{keyLabel(point.k, axis, t)}</td>}
              {plan.series && <td>{keyLabel(point.s, seriesAxis, t)}</td>}
              <td className={styles.numeric}>{valueText(point.v, answer, t)}</td>
              {!countsRows && <td className={styles.numeric}>{formatCount(point.n, t.locale)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
