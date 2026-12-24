"use client";

import { useEffect, useRef, useState } from "react";
import type { Problem } from "@/lib/board";
import type { Dataset } from "@/lib/data/types";
import { MAX_QUESTION } from "@/lib/plan/request";
import type { Suggestion } from "@/lib/suggest";
import { usePreferences } from "../Preferences";
import { answerProblemText } from "../problemText";
import ui from "../ui.module.css";
import { SentDialog } from "./SentDialog";
import styles from "./AskBar.module.css";

interface Props {
  dataset: Dataset;
  claude: boolean;
  asking: boolean;
  problem: Problem | null;
  suggestions: readonly Suggestion[];
  onAsk: (question: string) => Promise<boolean>;
  onPick: (suggestion: Suggestion) => void;
}

export function AskBar({ dataset, claude, asking, problem, suggestions, onAsk, onPick }: Props) {
  const { t } = usePreferences();
  const [question, setQuestion] = useState("");
  const [showSent, setShowSent] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // "/" jumps to the question box, unless the person is typing somewhere already.
  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || target.closest("input, textarea, select, dialog")) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);

  return (
    <div className={styles.bar}>
      <form
        className={styles.form}
        role="search"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onAsk(question)) setQuestion("");
        }}
      >
        <input
          ref={input}
          type="text"
          value={question}
          maxLength={MAX_QUESTION}
          autoComplete="off"
          enterKeyHint="search"
          aria-label={t.workspace.ask}
          aria-describedby={problem ? "ask-problem" : undefined}
          placeholder={t.workspace.placeholder}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <button type="submit" className={`${ui.button} ${ui.primary}`} disabled={asking || question.trim() === ""}>
          {asking ? t.workspace.thinking : t.workspace.submit}
        </button>
      </form>
      <div id="ask-problem" aria-live="polite">
        {problem && <p className={styles.problem}>{answerProblemText(problem, t)}</p>}
      </div>
      <div className={styles.below}>
        <ul className={styles.suggestions} aria-label={t.workspace.suggestions}>
          {suggestions.map((suggestion) => (
            <li key={suggestion.question}>
              <button type="button" onClick={() => onPick(suggestion)}>
                {suggestion.question}
              </button>
            </li>
          ))}
        </ul>
        {claude && (
          <button type="button" className={styles.sent} onClick={() => setShowSent(true)}>
            {t.answers.sent}
          </button>
        )}
      </div>
      {showSent && <SentDialog dataset={dataset} question={question} onClose={() => setShowSent(false)} />}
    </div>
  );
}
