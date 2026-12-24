"use client";

import { useId, useRef, useState } from "react";
import type { Key } from "@/lib/answer";
import type { Card } from "@/lib/board";
import type { Dataset } from "@/lib/data/types";
import { headline } from "@/lib/describe";
import { answerCsv, answerImage, download, fileName } from "@/lib/export";
import { formatCount } from "@/lib/format";
import type { Filter, Plan } from "@/lib/plan/schema";
import { AnswerBody } from "../AnswerBody";
import cardStyles from "../AnswerBody.module.css";
import { Icon } from "../Icon";
import { Menu } from "../Menu";
import { usePreferences } from "../Preferences";
import { answerProblemText, noticeText } from "../problemText";
import ui from "../ui.module.css";
import { PlanEditor } from "./PlanEditor";

type View = "chart" | "table" | "sql";

interface Props {
  card: Card;
  dataset: Dataset;
  filters: readonly Filter[];
  onPick: (column: string, value: string | null) => void;
  onEdit: (plan: Plan) => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function AnswerCard({ card, dataset, filters, onPick, onEdit, onRemove, onMoveUp, onMoveDown }: Props) {
  const { t } = usePreferences();
  const [view, setView] = useState<View>("chart");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const chart = useRef<HTMLDivElement>(null);
  const id = useId();
  const { answer } = card;

  // Only groups can be picked. A click on a month or a price range has no single value to filter by.
  const pickable = answer?.axis?.kind === "category" || answer?.axis?.kind === "number";
  const own = answer?.plan.dimension?.column;
  const filter = filters.find((entry) => entry.type === "values" && entry.column === own);
  const picked = pickable && filter?.type === "values" ? filter.values : [];
  const selected: Key[] = picked.map((value) => (answer?.axis?.kind === "number" && value !== null ? Number(value) : value));

  const copySql = async () => {
    if (!answer) return;
    await navigator.clipboard.writeText(answer.sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const savePicture = async () => {
    if (!answer) return;
    const { lead, rest } = headline(answer, t);
    const svg = chart.current?.querySelector("svg") ?? null;
    const source = `${dataset.name}, ${t.workspace.rowsColumns(formatCount(dataset.rows, t.locale), dataset.columns.length)}`;
    download(await answerImage(svg, { question: card.question, lead, rest, source }, answer, t), fileName(card.question, "png"));
  };

  return (
    <article className={cardStyles.card} aria-labelledby={id} aria-busy={card.busy}>
      <header className={cardStyles.question}>
        <h2 id={id}>{card.question}</h2>
        <Menu
          label={t.card.menu}
          items={[
            { label: t.card.csv, disabled: !answer, action: () => answer && download(new Blob([answerCsv(answer, t)], { type: "text/csv;charset=utf-8" }), fileName(card.question, "csv")) },
            { label: t.card.png, disabled: !answer || view !== "chart", action: () => void savePicture() },
            { label: t.card.moveUp, disabled: !onMoveUp, action: () => onMoveUp?.() },
            { label: t.card.moveDown, disabled: !onMoveDown, action: () => onMoveDown?.() },
            { label: t.card.remove, action: onRemove },
          ]}
        />
      </header>

      {card.notices.map((notice) => (
        <p key={notice.type} className={cardStyles.notice}>
          {noticeText(notice, t)}
        </p>
      ))}
      {editing && <PlanEditor plan={answer?.plan ?? card.plan} dataset={dataset} onChange={onEdit} />}

      {card.problem ? (
        <p className={cardStyles.problem}>{answerProblemText(card.problem, t)}</p>
      ) : answer ? (
        <div ref={chart} className={cardStyles.result} data-busy={card.busy}>
          {view === "sql" ? (
            <div className={cardStyles.sql}>
              <pre tabIndex={0}>{answer.sql}</pre>
              <button type="button" className={ui.button} onClick={() => void copySql()}>
                {copied ? t.card.copied : t.card.copySql}
              </button>
            </div>
          ) : (
            <AnswerBody answer={answer} view={view} selected={selected} onPick={pickable && own ? (key) => onPick(own, key === null ? null : String(key)) : undefined} />
          )}
        </div>
      ) : (
        <div className={cardStyles.waiting} />
      )}

      <footer className={cardStyles.footer}>
        <div className={ui.segments} role="group" aria-label={t.card.show}>
          {(["chart", "table", "sql"] as const).map((option) => (
            <button key={option} type="button" aria-pressed={view === option} disabled={!answer} onClick={() => setView(option)}>
              {t.card[option]}
            </button>
          ))}
        </div>
        <button type="button" className={cardStyles.edit} aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <Icon name="edit" size={16} />
          {t.card.edit}
        </button>
        {answer && (
          <span className={cardStyles.origin}>
            {card.source === "claude" ? `${t.answers.claude}, ` : ""}
            {t.card.scanned(formatCount(dataset.rows, t.locale), formatCount(Math.max(1, answer.ms), t.locale))}
          </span>
        )}
      </footer>
    </article>
  );
}
