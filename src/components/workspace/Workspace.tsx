"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Board, Interpretation, Interpreter } from "@/lib/board";
import type { ColumnMeta } from "@/lib/data/types";
import { formatCount } from "@/lib/format";
import { planReplySchema, type PlanFailure } from "@/lib/plan/request";
import type { Loading, LoadProblem } from "@/lib/session";
import { suggest, suggestFor } from "@/lib/suggest";
import { FileButton } from "../FileButton";
import { Header } from "../Header";
import { Icon } from "../Icon";
import { LoadingStatus } from "../LoadingStatus";
import { usePreferences } from "../Preferences";
import { problemText } from "../problemText";
import ui from "../ui.module.css";
import { AnswerCard } from "./AnswerCard";
import { AskBar } from "./AskBar";
import { ColumnRail } from "./ColumnRail";
import { FilterBar } from "./FilterBar";
import { ImportNotes } from "./ImportNotes";
import { RowsTable } from "./RowsTable";
import { ShareDialog } from "./ShareDialog";
import styles from "./Workspace.module.css";

const REQUEST_TIMEOUT = 25_000;

/** The only request the app makes with something the person typed. */
const interpret: Interpreter = async (request): Promise<Interpretation> => {
  const response = await fetch("/api/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  if (response.ok) return planReplySchema.parse(await response.json());
  const failure: PlanFailure = response.status === 429 ? "limited" : "unavailable";
  return { error: failure };
};

interface Props {
  board: Board;
  claude: boolean;
  loading: Loading | null;
  problem: LoadProblem | null;
  onFile: (file: File) => void;
  onDismissProblem: () => void;
}

export function Workspace({ board, claude, loading, problem, onFile, onDismissProblem }: Props) {
  const { t, localOnly } = usePreferences();
  const { dataset } = board;
  const state = useSyncExternalStore(board.subscribe, board.getState, board.getState);
  const [tab, setTab] = useState<"board" | "rows">("board");
  const [sharing, setSharing] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const suggestions = useMemo(() => suggest(dataset, t), [dataset, t]);
  const asked = new Set(state.cards.map((card) => card.question));
  const showBoard = () => {
    setTab("board");
    top.current?.scrollIntoView({ block: "nearest" });
  };

  const ask = async (question: string) => {
    setTab("board");
    const answered = await board.ask(question, claude && !localOnly ? interpret : null);
    if (answered) showBoard();
    return answered;
  };
  const askColumn = (column: ColumnMeta) => {
    const { question, plan } = suggestFor(column, dataset, t);
    showBoard();
    void board.add(question, plan, "suggested");
  };

  const ready = state.cards.some((card) => card.answer);
  return (
    <>
      <Header>
        <div className={styles.file}>
          <strong title={dataset.name}>{dataset.name}</strong>
          <span>{t.workspace.rowsColumns(formatCount(dataset.rows, t.locale), dataset.columns.length)}</span>
          {dataset.sample && <em>{t.workspace.sampleBadge}</em>}
        </div>
        <div className={styles.fileActions}>
          <FileButton label={t.header.newFile} disabled={loading !== null} onFile={onFile} />
          <button type="button" className={`${ui.button} ${ui.primary}`} disabled={!ready} onClick={() => setSharing(true)}>
            <Icon name="share" />
            {t.header.share}
          </button>
        </div>
      </Header>

      {(loading || problem) && (
        <div className={styles.banner}>
          {loading ? (
            <LoadingStatus loading={loading} />
          ) : (
            problem && (
              <p role="alert">
                {problemText(problem, t)}
                <button type="button" className={ui.icon} aria-label={t.share.close} onClick={onDismissProblem}>
                  <Icon name="close" />
                </button>
              </p>
            )
          )}
        </div>
      )}

      <AskBar
        dataset={dataset}
        claude={claude}
        asking={state.asking}
        problem={state.problem}
        suggestions={suggestions.filter(({ question }) => !asked.has(question)).slice(0, 5)}
        onAsk={ask}
        onPick={(suggestion) => {
          showBoard();
          void board.add(suggestion.question, suggestion.plan, "suggested");
        }}
      />

      <main className={styles.main}>
        <ColumnRail dataset={dataset} onAsk={askColumn} />
        <div className={styles.content} ref={top}>
          <div className={styles.bar}>
            <div className={ui.segments} role="group">
              {(["board", "rows"] as const).map((option) => (
                <button key={option} type="button" aria-pressed={tab === option} onClick={() => setTab(option)}>
                  {t.workspace.tabs[option]}
                </button>
              ))}
            </div>
            <FilterBar dataset={dataset} filters={state.filters} onChange={(filters) => void board.setFilters(filters)} />
          </div>
          <ImportNotes notes={dataset.notes} />
          {tab === "rows" ? (
            <RowsTable engine={board.engine} dataset={dataset} filters={state.filters} />
          ) : state.cards.length === 0 ? (
            <p className={styles.empty}>{t.workspace.emptyBoard}</p>
          ) : (
            <section className={styles.board} aria-label={t.workspace.boardLabel}>
              {state.cards.map((card, index) => (
                <AnswerCard
                  key={card.id}
                  card={card}
                  dataset={dataset}
                  filters={state.filters}
                  onPick={(column, value) => void board.toggleValue(column, value)}
                  onEdit={(plan) => void board.edit(card.id, plan)}
                  onRemove={() => board.remove(card.id)}
                  onMoveUp={index > 0 ? () => board.move(card.id, -1) : undefined}
                  onMoveDown={index < state.cards.length - 1 ? () => board.move(card.id, 1) : undefined}
                />
              ))}
            </section>
          )}
        </div>
      </main>

      {sharing && <ShareDialog dataset={dataset} cards={state.cards} onClose={() => setSharing(false)} />}
    </>
  );
}
