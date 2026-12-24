import { Board } from "./board";
import type { Engine } from "./data/engine";
import { ImportError, importFile, type ImportProblem, type SheetReader } from "./data/import";
import { loadSample } from "./data/samples";
import type { SampleId } from "./data/types";
import { messages, type Language } from "./i18n";
import { utc } from "./plan/dates";
import { suggest } from "./suggest";

export type Loading = { type: "file"; name: string } | { type: "sample"; sample: SampleId };
export type LoadProblem = ImportProblem | "engine" | "unreadable";

export interface SessionState {
  board: Board | null;
  loading: Loading | null;
  problem: LoadProblem | null;
}

/** How many of the suggested questions are answered as soon as a file opens. */
const STARTERS = 4;

/** Today on the person's own calendar, as UTC midnight like every other date in the app. */
export function localToday(now = new Date()): number {
  return utc(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Owns the open file. One file is open at a time, because the engine holds one table. */
export class Session {
  #state: SessionState = { board: null, loading: null, problem: null };
  readonly #listeners = new Set<() => void>();

  constructor(
    readonly openEngine: () => Promise<Engine>,
    readonly readSheet: SheetReader,
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly getState = (): SessionState => this.#state;

  #set(changes: Partial<SessionState>) {
    this.#state = { ...this.#state, ...changes };
    for (const listener of this.#listeners) listener();
  }

  /** Returns whether the file is open now. Whatever was open before stays when it is not. */
  async openFile(file: File, language: Language): Promise<boolean> {
    return this.#open({ type: "file", name: file.name }, language, (engine) =>
      importFile(engine, file, { today: localToday(), nameFor: (index) => messages[language].fileColumn(index), readSheet: this.readSheet }),
    );
  }

  async openSample(sample: SampleId, language: Language): Promise<boolean> {
    return this.#open({ type: "sample", sample }, language, (engine) =>
      loadSample(engine, sample, { language, today: localToday(), label: messages[language].landing.samples[sample].name }),
    );
  }

  async #open(loading: Loading, language: Language, load: (engine: Engine) => ReturnType<typeof loadSample>): Promise<boolean> {
    if (this.#state.loading) return false;
    this.#set({ loading, problem: null });
    let engine: Engine;
    try {
      engine = await this.openEngine();
    } catch {
      this.#set({ loading: null, problem: "engine" });
      return false;
    }
    try {
      const dataset = await load(engine);
      const board = new Board(engine, dataset);
      this.#set({ board, loading: null });
      void board.start(suggest(dataset, messages[language]).slice(0, STARTERS));
      return true;
    } catch (error) {
      this.#set({ loading: null, problem: error instanceof ImportError ? error.problem : "unreadable" });
      return false;
    }
  }

  dismissProblem() {
    this.#set({ problem: null });
  }
}
