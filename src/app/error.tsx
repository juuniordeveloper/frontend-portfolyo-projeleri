"use client";

import { Header } from "@/components/Header";
import { usePreferences } from "@/components/Preferences";
import styles from "@/components/report/Report.module.css";
import ui from "@/components/ui.module.css";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = usePreferences();
  return (
    <>
      <Header />
      <main className={styles.main}>
        <div className={styles.broken}>
          <h1>{t.error.title}</h1>
          <p>{t.error.body}</p>
          <p>
            <button type="button" className={`${ui.button} ${ui.primary}`} onClick={reset}>
              {t.error.retry}
            </button>
          </p>
        </div>
      </main>
    </>
  );
}
