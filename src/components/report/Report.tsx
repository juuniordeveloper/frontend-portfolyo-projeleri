"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { DAY, formatCount, formatDate } from "@/lib/format";
import { decodeReport, type Report as ReportData } from "@/lib/share/codec";
import { AnswerBody } from "../AnswerBody";
import cardStyles from "../AnswerBody.module.css";
import { Header } from "../Header";
import { usePreferences } from "../Preferences";
import ui from "../ui.module.css";
import styles from "./Report.module.css";

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};

/** A shared board. Everything on it was in the link; nothing is loaded for it. */
export function Report() {
  const { t } = usePreferences();
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  const [read, setRead] = useState<{ hash: string; report: ReportData | null } | null>(null);

  useEffect(() => {
    if (hash === null) return;
    let current = true;
    void decodeReport(hash).then((report) => {
      if (current) setRead({ hash, report });
    });
    return () => {
      current = false;
    };
  }, [hash]);

  const loading = hash === null || read?.hash !== hash;
  const report = loading ? null : (read?.report ?? null);
  return (
    <>
      <Header>
        <Link href="/" className={`${ui.button} ${styles.own}`}>
          {t.report.own}
        </Link>
      </Header>
      <main className={styles.main}>
        {loading ? (
          <p role="status">{t.report.loading}…</p>
        ) : !report ? (
          <div className={styles.broken}>
            <h1>{t.report.brokenTitle}</h1>
            <p>{t.report.broken}</p>
          </div>
        ) : (
          <>
            <div className={styles.head}>
              <h1>{report.title}</h1>
              <p>
                {t.report.from(report.source, formatCount(report.rows, t.locale))}. {t.report.created(formatDate(report.created, t.locale, DAY))}.{report.sample && ` ${t.report.sample}`}
              </p>
              <button type="button" className={ui.button} onClick={() => window.print()}>
                {t.report.print}
              </button>
            </div>
            <div className={styles.cards}>
              {report.cards.map((card, index) => (
                <article key={index} className={cardStyles.card}>
                  <header className={cardStyles.question}>
                    <h2>{card.question}</h2>
                  </header>
                  <div className={cardStyles.result}>
                    <AnswerBody answer={card.answer} view="chart" />
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
