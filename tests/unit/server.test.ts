import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/plan/route";
import type { PlanRequest } from "@/lib/plan/request";
import { emptyPlan } from "@/lib/plan/schema";
import { siteUrl } from "@/lib/site";
import { allow, MemoryCounter, RedisCounter, visitorAddress } from "@/lib/server/rate-limit";

const plan = { ...emptyPlan(), metric: { agg: "sum", column: "Tutar" }, dimension: { column: "Şehir", grain: null } };
const body: PlanRequest = {
  question: "ciroda kim şampiyon?",
  today: "2026-12-23",
  columns: [
    { name: "Şehir", type: "text", use: "dimension" },
    { name: "Tutar", type: "number", use: "measure" },
  ],
};

/** Stands in for api.anthropic.com, so the real SDK and the real route are tested together. */
let server: Server;
let reply: { status: number; body: unknown };
let calls: { headers: IncomingMessage["headers"]; body: Record<string, unknown> }[] = [];
const message = (text: string, stop_reason = "end_turn") => ({
  id: "msg_1", type: "message", role: "assistant", model: "test", stop_reason, stop_sequence: null,
  content: stop_reason === "refusal" ? [] : [{ type: "text", text, citations: null }],
  usage: { input_tokens: 1, output_tokens: 1 },
});

beforeAll(async () => {
  server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      calls.push({ headers: request.headers, body: JSON.parse(raw) });
      response.writeHead(reply.status, { "content-type": "application/json", "retry-after-ms": "1" }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
afterAll(() => void server.close());

let visitor = 0;
beforeEach(() => {
  calls = [];
  visitor += 1;
  reply = { status: 200, body: message(JSON.stringify({ plan })) };
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("ANTHROPIC_PROFILE", "");
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("DOKUM_DAILY_LIMIT", "1000");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ask = (payload: unknown = body, headers: Record<string, string> = {}) =>
  POST(
    new Request("https://dokum.example/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", "x-forwarded-for": `10.0.0.${visitor}`, ...headers },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
  );

describe("POST /api/plan", () => {
  it("passes the question on and returns the plan", async () => {
    const response = await ask();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ plan });
    expect(calls).toHaveLength(1);
    const sent = calls[0]?.body as { messages: { content: string }[]; output_config: { effort: string; format: { type: string } }; fallbacks: string };
    expect(JSON.parse(sent.messages[0]?.content ?? "")).toEqual(body);
    expect(sent.output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(sent.fallbacks).toBe("default");
    expect(calls[0]?.headers.authorization).toBe("Bearer test-key");
  });

  it("passes on that the columns cannot answer it", async () => {
    reply.body = message(JSON.stringify({ plan: null }));
    expect(await (await ask()).json()).toEqual({ plan: null });
  });

  it.each([
    ["a refusal", () => message("", "refusal")],
    ["a cut-off answer", () => message('{"plan":', "max_tokens")],
    ["a plan outside the schema", () => message(JSON.stringify({ plan: { ...plan, limit: 9999 } }))],
    ["free text", () => message("DROP TABLE data")],
  ])("does not trust %s", async (_, make) => {
    reply.body = make();
    const response = await ask();
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "unavailable" });
  });

  it("tells a full quota from an outage, without leaking details", async () => {
    reply = { status: 429, body: { type: "error", error: { type: "rate_limit_error", message: "org-secret limit" } } };
    expect((await ask()).status).toBe(429);
    reply = { status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid key test-key" } } };
    const response = await ask();
    expect(response.status).toBe(502);
    expect(await response.text()).toBe('{"error":"unavailable"}');
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/secret|test-key|şampiyon/);
  });

  it.each([
    ["another site", {}, { "sec-fetch-site": "cross-site" }, 403],
    ["a request with no origin at all", {}, { "sec-fetch-site": "" }, 403],
    ["a form post", {}, { "content-type": "text/plain" }, 415],
    ["broken JSON", "{", {}, 400],
    ["an extra field", { ...body, rows: [["İstanbul", 5]] }, {}, 400],
    ["an empty question", { ...body, question: "  " }, {}, 400],
    ["a very long question", { ...body, question: "a".repeat(301) }, {}, 400],
    ["too many columns", { ...body, columns: Array.from({ length: 101 }, () => body.columns[0]) }, {}, 400],
    ["a huge body", { ...body, question: "a".repeat(70_000) }, {}, 413],
  ])("turns away %s before calling Claude", async (_, payload, headers, status) => {
    expect((await ask(typeof payload === "object" && Object.keys(payload).length === 0 ? body : payload, headers)).status).toBe(status);
    expect(calls).toHaveLength(0);
  });

  it("limits how fast one visitor can ask", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 10; i += 1) statuses.push((await ask()).status);
    // A minute can turn over in the middle of the run, so only the shape is checked.
    expect(statuses.filter((status) => status === 200).length).toBeGreaterThanOrEqual(8);
    expect(calls.length).toBe(statuses.filter((status) => status === 200).length);
  });

  it("signs in with an ant profile when there is no key", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "dokum-"));
    mkdirSync(path.join(directory, "configs"));
    const credentials_path = path.join(directory, "signed-in.json");
    writeFileSync(path.join(directory, "configs", "default.json"), JSON.stringify({ authentication: { type: "user_oauth", client_id: "test", credentials_path } }));
    writeFileSync(credentials_path, JSON.stringify({ access_token: "from-profile", expires_at: Math.floor(Date.now() / 1000) + 3600 }), { mode: 0o600 });
    vi.stubEnv("ANTHROPIC_CONFIG_DIR", directory);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_PROFILE", "default");
    expect((await ask()).status).toBe(200);
    expect(calls[0]?.headers.authorization).toBe("Bearer from-profile");
    rmSync(directory, { recursive: true });
  });

  it("is off without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await ask()).status).toBe(503);
    expect(calls).toHaveLength(0);
  });
});

describe("the public address", () => {
  it.each([
    ["", "", "http://localhost:3000/"],
    ["", "dokum.vercel.app", "https://dokum.vercel.app/"],
    ["https://dokum.example", "dokum.vercel.app", "https://dokum.example/"],
  ])("SITE_URL=%s on %s", (own, vercel, expected) => {
    vi.stubEnv("SITE_URL", own);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", vercel);
    expect(siteUrl().href).toBe(expected);
  });
});

describe("limits", () => {
  const limits = { perMinute: 2, perDay: 3, siteDay: 5 };
  it("count per minute, per day and for everyone together", async () => {
    const counter = new MemoryCounter(() => clock);
    let clock = Date.UTC(2026, 0, 1);
    const tries = async (who: string, times: number) => {
      const results: boolean[] = [];
      for (let i = 0; i < times; i += 1) results.push(await allow(counter, who, limits, clock));
      return results;
    };
    expect(await tries("a", 3)).toEqual([true, true, false]);
    clock += 60_000;
    expect(await tries("a", 2)).toEqual([true, false]);
    clock += 60_000;
    expect(await tries("b", 2)).toEqual([true, true]);
    expect(await tries("c", 1)).toEqual([false]);
    clock += 86_400_000;
    expect(await tries("c", 1)).toEqual([true]);
  });

  it("forget old visitors instead of growing without end", async () => {
    const counter = new MemoryCounter(() => 0);
    for (let i = 0; i < 25_000; i += 1) await counter.increment(`k${i}`, 60);
    expect((counter as unknown as { windows: Map<string, unknown> }).windows.size).toBeLessThanOrEqual(10_000);
  });

  it("fall back to their own count when Redis is down", async () => {
    const down = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    const counter = new RedisCounter("https://redis.example/", "t", new MemoryCounter());
    expect([await counter.increment("k", 60), await counter.increment("k", 60)]).toEqual([1, 2]);
    down.mockResolvedValue(Response.json([{ result: 41 }, { result: 0 }]));
    expect(await counter.increment("k", 60)).toBe(41);
    expect(down.mock.lastCall?.[0]).toBe("https://redis.example/pipeline");
  });

  it.each([
    ["1.2.3.4, 9.9.9.9", "9.9.9.9"],
    ["2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"],
    ["2001:db8:1:2:bbbb:cccc:dddd:eeee", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::ffff:1.2.3.4", "::ffff:1.2.3.4"],
  ])("know a visitor by %s", (header, expected) => {
    expect(visitorAddress(new Headers({ "x-forwarded-for": header, "x-real-ip": "6.6.6.6" }))).toBe(expected);
  });
});
