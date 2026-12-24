"use client";

import { useSyncExternalStore } from "react";
import { engineProgress, subscribeToEngine } from "@/lib/data/browser-engine";
import type { Loading } from "@/lib/session";
import { usePreferences } from "./Preferences";
import styles from "./LoadingStatus.module.css";

export function LoadingStatus({ loading }: { loading: Loading }) {
  const { t } = usePreferences();
  const progress = useSyncExternalStore(subscribeToEngine, engineProgress, () => 0);
  const ready = progress >= 1;
  const stage = !ready ? t.loading.engine : loading.type === "sample" ? t.loading.sample : t.loading.file;
  return (
    <div className={styles.status} role="status">
      <strong>{loading.type === "file" ? loading.name : t.landing.samples[loading.sample].name}</strong>
      <span>{stage}…</span>
      <div className={styles.track} data-waiting={ready}>
        <div style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <small>{ready ? "\u00a0" : t.loading.first}</small>
    </div>
  );
}
