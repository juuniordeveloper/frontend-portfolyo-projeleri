"use client";

import type { Dataset } from "@/lib/data/types";
import { buildPlanRequest } from "@/lib/plan/request";
import { Dialog } from "../Dialog";
import styles from "../Dialog.module.css";
import { usePreferences } from "../Preferences";

/** Shows the real request, built by the same function that sends it. */
export function SentDialog({ dataset, question, onClose }: { dataset: Dataset; question: string; onClose: () => void }) {
  const { t, localOnly, setLocalOnly } = usePreferences();
  return (
    <Dialog title={t.answers.sentTitle} onClose={onClose}>
      <p>{t.answers.sentLead}</p>
      <pre tabIndex={0}>{JSON.stringify(buildPlanRequest(question || t.workspace.placeholder, dataset), null, 2)}</pre>
      <label className={styles.check}>
        <input type="checkbox" checked={localOnly} onChange={(event) => setLocalOnly(event.target.checked)} />
        {t.answers.localOnly}
        <small>{t.answers.localOnlyHint}</small>
      </label>
    </Dialog>
  );
}
