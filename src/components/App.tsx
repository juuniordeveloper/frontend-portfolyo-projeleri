"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { openEngine } from "@/lib/data/browser-engine";
import { readSheet } from "@/lib/data/read-sheet";
import type { SampleId } from "@/lib/data/types";
import { Session } from "@/lib/session";
import { Landing } from "./landing/Landing";
import { usePreferences } from "./Preferences";
import { useFileDrop } from "./useFileDrop";
import styles from "./App.module.css";

const Workspace = dynamic(() => import("./workspace/Workspace").then((module) => module.Workspace), { ssr: false });

const readSample = (value: string | null): SampleId | null => (value === "orders" || value === "rides" ? value : null);

/**
 * The address decides what is on screen: `?sample=orders` can be linked to, and `?file` marks a
 * person's own file, which lives only in this tab.
 */
export function App({ claude }: { claude: boolean }) {
  const { t, language } = usePreferences();
  const [session] = useState(() => new Session(openEngine, readSheet));
  const { board, loading, problem } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const params = useSearchParams();
  const sample = readSample(params.get("sample"));

  const openFile = async (file: File) => {
    if (await session.openFile(file, language)) {
      window.history.pushState(null, "", "/?file");
      window.scrollTo(0, 0);
    }
  };
  const dragging = useFileDrop((file) => void openFile(file));

  const openLinkedSample = useEffectEvent((wanted: SampleId) => {
    if (session.getState().board?.dataset.sample !== wanted) void session.openSample(wanted, language);
  });
  useEffect(() => {
    if (sample) openLinkedSample(sample);
  }, [sample]);

  const onBoard = board !== null && (sample ? board.dataset.sample === sample : params.has("file") && board.dataset.sample === null);

  // A person's own file cannot be reopened after a reload, so leaving asks first.
  const ownFile = onBoard && board.dataset.sample === null;
  useEffect(() => {
    if (!ownFile) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [ownFile]);

  return (
    <>
      {board && (
        <div hidden={!onBoard}>
          <Workspace key={board.dataset.id} board={board} claude={claude} loading={loading} problem={problem} onFile={(file) => void openFile(file)} onDismissProblem={() => session.dismissProblem()} />
        </div>
      )}
      {!onBoard && (
        <Landing
          claude={claude}
          dragging={dragging}
          loading={loading}
          problem={problem}
          onFile={(file) => void openFile(file)}
          onSample={(next) => {
            window.history.pushState(null, "", `/?sample=${next}`);
            window.scrollTo(0, 0);
          }}
          onIntent={() => void openEngine().catch(() => undefined)}
        />
      )}
      {dragging && onBoard && (
        <div className={styles.overlay} aria-hidden="true">
          <p>{t.workspace.dropAnywhere}</p>
        </div>
      )}
    </>
  );
}
