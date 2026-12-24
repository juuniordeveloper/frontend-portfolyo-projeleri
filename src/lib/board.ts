import { runPlan, type Answer, type AnswerSource } from "./answer";
import type { Engine } from "./data/engine";
import type { Dataset } from "./data/types";
import { parseQuestion } from "./plan/parse";
import { buildPlanRequest, type PlanFailure, type PlanRequest } from "./plan/request";
import { PlanError, type PlanProblem } from "./plan/resolve";
import type { Filter, Plan } from "./plan/schema";

export type Interpretation = { plan: Plan | null } | { error: PlanFailure };
/** Sends a question to Claude. Everything that leaves the browser is in the request. */
export type Interpreter = (request: PlanRequest) => Promise<Interpretation>;

/** Something the person should know about how their question was read. */
export type Notice = { type: "partly"; words: string[] } | { type: PlanFailure };
export type Problem = PlanProblem | { code: "noMatch" | "claudeNoMatch" | "failed" };

export interface Card {
  id: string;
  question: string;
  plan: Plan;
  source: AnswerSource;
  notices: Notice[];
  /** Kept while a new result is on its way, so the card does not blink. */
  answer: Answer | null;
  busy: boolean;
  problem: Problem | null;
}

export interface BoardState {
  /** Newest first. */
  cards: readonly Card[];
  /** Applied to every card. */
  filters: readonly Filter[];
  asking: boolean;
  /** Why the last question did not become a card. */
  problem: Problem | null;
}

const MAX_CARDS = 30;

const problemOf = (error: unknown): Problem => (error instanceof PlanError ? error.problem : { code: "failed" });

/** The state behind the workspace: questions, their answers and the filters they share. */
export class Board {
  #state: BoardState = { cards: [], filters: [], asking: false, problem: null };
  readonly #listeners = new Set<() => void>();
  /** The newest run of each card. Results of older runs are dropped when they arrive. */
  readonly #runs = new Map<string, number>();
  #run = 0;
  #next = 0;

  constructor(
    readonly engine: Engine,
    readonly dataset: Dataset,
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  readonly getState = (): BoardState => this.#state;

  #set(changes: Partial<BoardState>) {
    this.#state = { ...this.#state, ...changes };
    for (const listener of this.#listeners) listener();
  }

  #update(id: string, changes: Partial<Card>) {
    this.#set({ cards: this.#state.cards.map((card) => (card.id === id ? { ...card, ...changes } : card)) });
  }

  async #execute(id: string) {
    const card = this.#state.cards.find((entry) => entry.id === id);
    if (!card) return;
    const run = ++this.#run;
    this.#runs.set(id, run);
    this.#update(id, { busy: true });
    let changes: Partial<Card>;
    try {
      changes = { answer: await runPlan(this.engine, this.dataset, card.plan, this.#state.filters), problem: null };
    } catch (error) {
      changes = { answer: null, problem: problemOf(error) };
    }
    if (this.#runs.get(id) === run) this.#update(id, { ...changes, busy: false });
  }

  /** Puts a question with a known plan on top of the board. */
  async add(question: string, plan: Plan, source: AnswerSource, notices: Notice[] = []) {
    const card: Card = { id: `card-${++this.#next}`, question, plan, source, notices, answer: null, busy: true, problem: null };
    this.#set({ cards: [card, ...this.#state.cards].slice(0, MAX_CARDS), problem: null });
    await this.#execute(card.id);
  }

  /** Fills an empty board, keeping the given order. */
  async start(entries: readonly { question: string; plan: Plan }[]) {
    const cards = entries.map((entry): Card => ({ ...entry, id: `card-${++this.#next}`, source: "suggested", notices: [], answer: null, busy: true, problem: null }));
    this.#set({ cards });
    await Promise.all(cards.map((card) => this.#execute(card.id)));
  }

  /**
   * The browser reads the question first. Only when it leaves words unexplained, and the person has
   * not switched this off, does the question go to Claude.
   */
  async ask(question: string, interpret: Interpreter | null): Promise<boolean> {
    const text = question.trim();
    if (!text || this.#state.asking) return false;
    const local = parseQuestion(text, this.dataset);
    if (local.plan && local.unknown.length === 0) {
      await this.add(text, local.plan, "local");
      return true;
    }

    const notices: Notice[] = [];
    if (interpret) {
      this.#set({ asking: true, problem: null });
      const reply = await interpret(buildPlanRequest(text, this.dataset)).catch((): Interpretation => ({ error: "unavailable" }));
      this.#set({ asking: false });
      if ("plan" in reply && reply.plan) {
        await this.add(text, reply.plan, "claude");
        return true;
      }
      if ("error" in reply) notices.push({ type: reply.error });
      else if (!local.plan) {
        this.#set({ problem: { code: "claudeNoMatch" } });
        return false;
      }
    }

    if (!local.plan) {
      this.#set({ problem: { code: "noMatch" } });
      return false;
    }
    await this.add(text, local.plan, "local", [{ type: "partly", words: local.unknown }, ...notices]);
    return true;
  }

  async edit(id: string, plan: Plan) {
    this.#update(id, { plan, source: "edited", notices: [] });
    await this.#execute(id);
  }

  remove(id: string) {
    this.#runs.delete(id);
    this.#set({ cards: this.#state.cards.filter((card) => card.id !== id) });
  }

  /** Swaps a card with its neighbour: -1 towards the top. */
  move(id: string, by: -1 | 1) {
    const cards = [...this.#state.cards];
    const from = cards.findIndex((card) => card.id === id);
    const to = from + by;
    const [card, other] = [cards[from], cards[to]];
    if (!card || !other) return;
    cards[from] = other;
    cards[to] = card;
    this.#set({ cards });
  }

  /** Adds a value to the board's filter on that column, or takes it out when it is already there. */
  async toggleValue(column: string, value: string | null) {
    const { filters } = this.#state;
    const current = filters.find((filter) => filter.type === "values" && filter.column === column);
    const before = current?.type === "values" ? current.values : [];
    const values = before.includes(value) ? before.filter((entry) => entry !== value) : [...before, value].slice(-50);
    const next: Filter = { type: "values", column, exclude: false, values };
    if (values.length === 0) await this.setFilters(filters.filter((filter) => filter !== current));
    else await this.setFilters(current ? filters.map((filter) => (filter === current ? next : filter)) : [...filters, next]);
  }

  async setFilters(filters: readonly Filter[]) {
    this.#set({ filters });
    await Promise.all(this.#state.cards.map((card) => this.#execute(card.id)));
  }
}
