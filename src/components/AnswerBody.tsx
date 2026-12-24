"use client";

import type { Answer, Key } from "@/lib/answer";
import { axisTitle, filterLabel, headline, keyLabel } from "@/lib/describe";
import { DAY, formatCount, formatDate } from "@/lib/format";
import { MAX_SERIES } from "@/lib/plan/compile";
import { Chart } from "./charts/Chart";
import { ResultTable } from "./charts/ResultTable";
import { usePreferences } from "./Preferences";
import styles from "./AnswerBody.module.css";

interface Props {
  answer: Answer;
  view: "chart" | "table";
  selected?: readonly Key[];
  onPick?: (key: Key) => void;
}

/** The answer in words, the filters behind it, and the chart or table. Shared by the board and reports. */
export function AnswerBody({ answer, view, selected, onPick }: Props) {
  const { t } = usePreferences();
  const { plan, points, axis, anchor } = answer;
  const { lead, rest } = headline(answer, t);
  const filters = [...plan.filters, ...answer.boardFilters];
  const last = points.at(-1);
  const shown = new Set(points.map((point) => point.s)).size;

  const notes: string[] = [];
  if (axis?.kind === "category" && !plan.series && answer.groups > points.length) {
    notes.push(t.card.limited(formatCount(points.length, t.locale), formatCount(answer.groups, t.locale)));
  }
  if (answer.chart === "line" && plan.series && answer.groups > MAX_SERIES) {
    notes.push(t.card.seriesLimited(formatCount(shown, t.locale), formatCount(answer.groups, t.locale)));
  }
  if (answer.partial && last) notes.push(t.card.partial(keyLabel(last.k, axis, t)));
  if (anchor !== null && filters.some((filter) => filter.type === "period")) notes.push(t.card.anchorNote(formatDate(anchor, t.locale, DAY)));

  return (
    <>
      <div className={styles.words}>
        <p className={answer.axis ? styles.lead : styles.number}>{lead}</p>
        {rest && <p className={styles.rest}>{rest}</p>}
      </div>
      {filters.length > 0 && (
        <ul className={styles.filters} aria-label={t.workspace.filters}>
          {filters.map((filter, index) => (
            <li key={index}>{filterLabel(filter, anchor, t)}</li>
          ))}
        </ul>
      )}
      {answer.axis && <p className={styles.axis}>{axisTitle(plan, t)}</p>}
      {view === "table" ? <ResultTable answer={answer} t={t} /> : <Chart answer={answer} t={t} selected={selected} onPick={onPick} />}
      {notes.length > 0 && <p className={styles.notes}>{notes.join(" ")}</p>}
    </>
  );
}
