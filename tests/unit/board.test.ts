import { beforeEach, describe, expect, it, vi } from "vitest";
import { Board, type Interpreter } from "@/lib/board";
import type { Engine } from "@/lib/data/engine";
import { importFile } from "@/lib/data/import";
import { emptyPlan, type Plan } from "@/lib/plan/schema";
import { createTestEngine } from "../engine";

const CSV = `Tarih;Şehir;Kanal;Tutar
01.11.2026;İstanbul;Web;1.200,50 ₺
02.11.2026;Ankara;Mobil;300,00 ₺
05.12.2026;İstanbul;Mobil;700,25 ₺
09.12.2026;İzmir;Web;90,00 ₺`;

const byCity: Plan = { ...emptyPlan(), metric: { agg: "sum", column: "Tutar" }, dimension: { column: "Şehir", grain: null } };
let engine: Engine;
let board: Board;

beforeEach(async () => {
  engine ??= await createTestEngine();
  const dataset = await importFile(engine, new File([CSV], "satış.csv"), { today: Date.UTC(2026, 11, 24), nameFor: String, readSheet: () => Promise.reject(new Error()) });
  board = new Board(engine, dataset);
});

const top = () => {
  const card = board.getState().cards[0];
  if (!card) throw new Error("The board is empty");
  return card;
};

describe("asking", () => {
  it("answers in the browser without calling Claude when every word is understood", async () => {
    const claude = vi.fn<Interpreter>();
    expect(await board.ask("en çok hangi şehir satmış?", claude)).toBe(true);
    expect(claude).not.toHaveBeenCalled();
    expect(top()).toMatchObject({ source: "local", busy: false, notices: [] });
    expect(top().answer?.points[0]).toMatchObject({ k: "İstanbul", v: 1900.75 });
  });

  it("sends only the question and the columns when it does call Claude", async () => {
    const claude = vi.fn<Interpreter>().mockResolvedValue({ plan: byCity });
    await board.ask("cironun şampiyonu kim, şehirlere bakınca?", claude);
    expect(top().source).toBe("claude");
    const [request] = claude.mock.calls[0] ?? [];
    expect(Object.keys(request ?? {}).sort()).toEqual(["columns", "question", "today"]);
    const sent = JSON.stringify(request);
    for (const secret of ["İstanbul", "Ankara", "İzmir", "1200", "1.200", "satış.csv", "Mobil"]) expect(sent).not.toContain(secret);
  });

  it("falls back to its own reading and says so when Claude cannot be reached", async () => {
    await board.ask("şehirlere göre acayip tutar", () => Promise.reject(new Error("offline")));
    expect(top().source).toBe("local");
    expect(top().notices).toEqual([{ type: "partly", words: ["acayip"] }, { type: "unavailable" }]);
    await board.ask("şehirlere göre acayip tutar", async () => ({ error: "limited" }));
    expect(top().notices.at(-1)).toEqual({ type: "limited" });
  });

  it("names the words it skipped when there is no Claude", async () => {
    await board.ask("şehirlere göre fevkalade tutar", null);
    expect(top().notices).toEqual([{ type: "partly", words: ["fevkalade"] }]);
  });

  it("explains itself instead of adding a card when nothing matches", async () => {
    expect(await board.ask("merhaba nasılsın", null)).toBe(false);
    expect(board.getState()).toMatchObject({ cards: [], problem: { code: "noMatch" } });
    expect(await board.ask("merhaba nasılsın", async () => ({ plan: null }))).toBe(false);
    expect(board.getState().problem).toEqual({ code: "claudeNoMatch" });
  });

  it("shows a plan with a made-up column as a problem, not a crash", async () => {
    await board.ask("cironun şampiyonu kim?", async () => ({ plan: { ...byCity, dimension: { column: "Bölge", grain: null } } }));
    expect(top()).toMatchObject({ answer: null, busy: false, problem: { code: "unknownColumn", column: "Bölge" } });
  });

  it("ignores a second question while the first is on its way", async () => {
    let finish: (value: { plan: Plan }) => void = () => undefined;
    const slow: Interpreter = () => new Promise((resolve) => (finish = resolve));
    const first = board.ask("cironun şampiyonu kim?", slow);
    expect(await board.ask("en çok hangi şehir satmış?", slow)).toBe(false);
    finish({ plan: byCity });
    await first;
    expect(board.getState().cards).toHaveLength(1);
  });
});

describe("filtering", () => {
  it("filters every other card and leaves the picked one whole", async () => {
    await board.add("toplam", { ...emptyPlan(), metric: { agg: "sum", column: "Tutar" } }, "suggested");
    await board.add("şehirler", byCity, "suggested");
    await board.toggleValue("Şehir", "İstanbul");
    const [cities, total] = board.getState().cards;
    expect(cities?.answer?.points).toHaveLength(3);
    expect(total?.answer?.points[0]?.v).toBe(1900.75);
    await board.toggleValue("Şehir", "Ankara");
    expect(board.getState().cards[1]?.answer?.points[0]?.v).toBe(2200.75);
    await board.toggleValue("Şehir", "İstanbul");
    await board.toggleValue("Şehir", "Ankara");
    expect(board.getState().filters).toEqual([]);
    expect(board.getState().cards[1]?.answer?.points[0]?.v).toBe(2290.75);
  });

  it("keeps the latest result when filters change faster than queries finish", async () => {
    await board.add("toplam", { ...emptyPlan(), metric: { agg: "sum", column: "Tutar" } }, "suggested");
    await Promise.all([board.toggleValue("Şehir", "İstanbul"), board.toggleValue("Şehir", "Ankara"), board.toggleValue("Şehir", "İstanbul")]);
    expect(top()).toMatchObject({ busy: false });
    expect(top().answer?.points[0]?.v).toBe(300);
  });
});

describe("arranging", () => {
  it("edits, moves and removes cards", async () => {
    await board.start([
      { question: "a", plan: byCity },
      { question: "b", plan: emptyPlan() },
    ]);
    const names = () => board.getState().cards.map((card) => card.question);
    expect(names()).toEqual(["a", "b"]);
    const id = top().id;
    board.move(id, -1);
    expect(names()).toEqual(["a", "b"]);
    board.move(id, 1);
    expect(names()).toEqual(["b", "a"]);
    await board.edit(id, { ...byCity, metric: { agg: "count", column: null } });
    expect(board.getState().cards[1]).toMatchObject({ source: "edited", answer: { points: [{ v: 2 }, { v: 1 }, { v: 1 }] } });
    board.remove(id);
    expect(names()).toEqual(["b"]);
  });

  it("does not bring back a card that was removed while it was loading", async () => {
    const adding = board.add("a", byCity, "suggested");
    board.remove(top().id);
    await adding;
    expect(board.getState().cards).toEqual([]);
  });
});
