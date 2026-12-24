"use client";

import type { SampleId } from "@/lib/data/types";
import type { Loading, LoadProblem } from "@/lib/session";
import { SOURCE_URL } from "@/lib/site";
import { FileButton } from "../FileButton";
import { Header } from "../Header";
import { LoadingStatus } from "../LoadingStatus";
import { usePreferences } from "../Preferences";
import { problemText } from "../problemText";
import { Pour } from "./Pour";
import styles from "./Landing.module.css";

const SAMPLES: readonly SampleId[] = ["orders", "rides"];

/** The real request, for the made-up shop in the examples. */
const REQUEST = {
  tr: `{
  "question": "yılbaşı haftasında hangi şehir öne çıkmış?",
  "today": "2026-12-23",
  "columns": [
    { "name": "Tarih", "type": "datetime", "use": "time" },
    { "name": "Şehir", "type": "text", "use": "dimension" },
    { "name": "Tutar", "type": "number", "use": "measure" }
  ]
}`,
  en: `{
  "question": "which city stood out around new year?",
  "today": "2026-12-23",
  "columns": [
    { "name": "Date", "type": "datetime", "use": "time" },
    { "name": "City", "type": "text", "use": "dimension" },
    { "name": "Amount", "type": "number", "use": "measure" }
  ]
}`,
};

interface Props {
  claude: boolean;
  dragging: boolean;
  loading: Loading | null;
  problem: LoadProblem | null;
  onFile: (file: File) => void;
  onSample: (sample: SampleId) => void;
  /** The person is about to open something: a chance to fetch the engine early. */
  onIntent: () => void;
}

export function Landing({ claude, dragging, loading, problem, onFile, onSample, onIntent }: Props) {
  const { t, language } = usePreferences();
  const { landing } = t;
  return (
    <>
      <Header />
      <main className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.intro}>
            <h1>{landing.title}</h1>
            <p className={styles.lead}>{landing.lead}</p>

            <div className={styles.drop} data-dragging={dragging} onPointerEnter={onIntent} onFocus={onIntent}>
              {loading ? (
                <LoadingStatus loading={loading} />
              ) : (
                <>
                  <p className={styles.dropTitle}>{dragging ? landing.dropActive : landing.drop}</p>
                  <FileButton label={landing.choose} primary onFile={onFile} />
                  <p className={styles.formats}>{landing.formats}</p>
                </>
              )}
            </div>
            {problem && (
              <p className={styles.problem} role="alert">
                {problemText(problem, t)}
              </p>
            )}

            <div className={styles.samples} onPointerEnter={onIntent}>
              <p>{landing.or}</p>
              <div>
                {SAMPLES.map((sample) => (
                  <button key={sample} type="button" disabled={loading !== null} onClick={() => onSample(sample)}>
                    <strong>{landing.samples[sample].name}</strong>
                    <span>{landing.samples[sample].detail}</span>
                  </button>
                ))}
              </div>
              <small>{landing.samplesNote}</small>
            </div>
          </div>
          <Pour />
        </section>

        <section className={styles.files}>
          <div>
            <h2>{landing.files.title}</h2>
            <p>{landing.files.lead}</p>
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">{landing.files.before}</th>
                <th scope="col">{landing.files.after}</th>
                <th scope="col">
                  <span className="visually-hidden">{landing.files.what}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {landing.files.rows.map((row) => (
                <tr key={row.before}>
                  <td data-changed={row.before !== row.after}>{row.before}</td>
                  <td>
                    <mark>{row.after}</mark>
                  </td>
                  <td>{row.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className={styles.privacy}>
          <div>
            <h2>{landing.privacy.title}</h2>
            <p>{claude ? landing.privacy.withClaude : landing.privacy.withoutClaude}</p>
          </div>
          <pre tabIndex={0}>{claude ? REQUEST[language] : "Content-Security-Policy:\n  default-src 'none';\n  connect-src 'self';\n  form-action 'none';\n  …"}</pre>
        </section>
      </main>
      <footer className={styles.footer}>
        <p>{t.footer}</p>
        <a href={SOURCE_URL} target="_blank" rel="noreferrer">
          {t.header.source}
        </a>
      </footer>
    </>
  );
}
