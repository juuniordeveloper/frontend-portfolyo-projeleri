import "server-only";

/**
 * Every question that reaches Claude costs the site owner money, so the endpoint counts them. With an
 * Upstash Redis configured the counts are shared by all server instances; without one each instance
 * keeps its own, which still stops a loop but not a determined crowd. Set a spend limit in the
 * Claude Console as well.
 */
export interface Counter {
  /** Adds one to `key` and returns the new total for the current window. */
  increment(key: string, windowSeconds: number): Promise<number>;
}

const MAX_KEYS = 10_000;

export class MemoryCounter implements Counter {
  private readonly windows = new Map<string, { count: number; expires: number }>();
  constructor(private readonly now: () => number = Date.now) {}

  async increment(key: string, windowSeconds: number): Promise<number> {
    const now = this.now();
    const current = this.windows.get(key);
    if (current && current.expires > now) return ++current.count;
    if (this.windows.size >= MAX_KEYS) this.prune(now);
    this.windows.set(key, { count: 1, expires: now + windowSeconds * 1000 });
    return 1;
  }

  /** Keeps memory bounded when someone rotates addresses. Oldest entries go first. */
  private prune(now: number) {
    for (const [key, window] of this.windows) if (window.expires <= now) this.windows.delete(key);
    for (const key of this.windows.keys()) {
      if (this.windows.size < MAX_KEYS) break;
      this.windows.delete(key);
    }
  }
}

export class RedisCounter implements Counter {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fallback: Counter,
  ) {}

  async increment(key: string, windowSeconds: number): Promise<number> {
    try {
      const response = await fetch(`${this.url.replace(/\/$/, "")}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.token}` },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, String(windowSeconds), "NX"],
        ]),
        signal: AbortSignal.timeout(1500),
        cache: "no-store",
      });
      const [reply] = (await response.json()) as { result?: number }[];
      if (response.ok && typeof reply?.result === "number") return reply.result;
    } catch {
      // Counting must not take the feature down, and it must not switch itself off either.
    }
    return this.fallback.increment(key, windowSeconds);
  }
}

const HOUR = 3600;
const DAY = 24 * HOUR;

export interface Limits {
  perMinute: number;
  perDay: number;
  /** All visitors together. Caps the worst day. */
  siteDay: number;
}

export async function allow(counter: Counter, visitor: string, limits: Limits, now = Date.now()): Promise<boolean> {
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / (DAY * 1000));
  // In order: a blocked visitor must not use up the site's allowance.
  if ((await counter.increment(`dokum:m:${visitor}:${minute}`, 60)) > limits.perMinute) return false;
  if ((await counter.increment(`dokum:d:${visitor}:${day}`, DAY)) > limits.perDay) return false;
  return (await counter.increment(`dokum:site:${day}`, DAY)) <= limits.siteDay;
}

/**
 * The address the nearest proxy saw. Earlier entries in x-forwarded-for come from the client and can
 * be made up, so only the last one counts.
 */
export function visitorAddress(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return network(forwarded || headers.get("x-real-ip")?.trim() || "unknown").slice(0, 64);
}

/** One home connection owns a whole /64 of IPv6 addresses, so those count as one visitor. */
function network(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail.split(":").filter(Boolean);
  const groups = address.includes("::") ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

function positive(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const memory = new MemoryCounter();
export function counterFromEnv(env: NodeJS.ProcessEnv = process.env): Counter {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new RedisCounter(url, token, memory) : memory;
}
export function limitsFromEnv(env: NodeJS.ProcessEnv = process.env): Limits {
  return { perMinute: 8, perDay: 60, siteDay: positive(env.DOKUM_DAILY_LIMIT, 300) };
}
