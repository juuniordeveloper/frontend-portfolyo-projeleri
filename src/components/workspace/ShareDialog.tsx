"use client";

import { useEffect, useState } from "react";
import type { Card } from "@/lib/board";
import type { Dataset } from "@/lib/data/types";
import { formatCount } from "@/lib/format";
import { encodeReport, LONG_LINK } from "@/lib/share/codec";
import { Dialog } from "../Dialog";
import styles from "../Dialog.module.css";
import { usePreferences } from "../Preferences";
import ui from "../ui.module.css";

export function ShareDialog({ dataset, cards, onClose }: { dataset: Dataset; cards: readonly Card[]; onClose: () => void }) {
  const { t } = usePreferences();
  const [title, setTitle] = useState(() => t.share.defaultTitle(dataset.name.replace(/\.(csv|tsv|txt|xlsx)$/i, "")));
  const [link, setLink] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    let current = true;
    const report = {
      title: title.trim() || dataset.name,
      source: dataset.name,
      rows: dataset.rows,
      created: Date.now(),
      sample: dataset.sample !== null,
      cards: cards.flatMap(({ question, answer }) => (answer ? [{ question, answer }] : [])),
    };
    encodeReport(report).then(
      (encoded) => {
        if (current) setLink(`${window.location.origin}/r#${encoded}`);
      },
      () => {
        if (current) setState("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [title, dataset, cards]);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <Dialog title={t.share.title} onClose={onClose}>
      <p>{t.share.lead}</p>
      <label className={styles.field}>
        {t.share.name}
        <input
          type="text"
          value={title}
          maxLength={150}
          onChange={(event) => {
            setTitle(event.target.value);
            setState("idle");
          }}
        />
      </label>
      <p className={styles.quiet}>{t.share.includes}</p>
      {link && link.length > LONG_LINK && <p className={styles.quiet}>{t.share.long(formatCount(link.length, t.locale))}</p>}
      <div className={styles.actions}>
        <button type="button" className={`${ui.button} ${ui.primary}`} disabled={!link} onClick={() => void copy()}>
          {state === "copied" ? t.share.copied : t.share.copy}
        </button>
        {link && (
          <a className={ui.button} href={link} target="_blank" rel="noopener">
            {t.share.open}
          </a>
        )}
      </div>
      <p aria-live="polite" className={styles.failed}>
        {state === "failed" ? t.share.failed : ""}
      </p>
    </Dialog>
  );
}
