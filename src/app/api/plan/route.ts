import { MAX_REQUEST_BYTES, planRequestSchema, type PlanFailure } from "@/lib/plan/request";
import type { Plan } from "@/lib/plan/schema";
import { claudeEnabled, planWithClaude } from "@/lib/server/claude";
import { isSameOrigin, readLimited } from "@/lib/server/http";
import { allow, counterFromEnv, limitsFromEnv, visitorAddress } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;

const reply = (body: { plan: Plan | null } | { error: PlanFailure | "invalid" }, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  if (!claudeEnabled()) return reply({ error: "unavailable" }, 503);
  if (!isSameOrigin(request)) return reply({ error: "invalid" }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "invalid" }, 415);

  const body = await readLimited(request, MAX_REQUEST_BYTES);
  if (body === null) return reply({ error: "invalid" }, 413);
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return reply({ error: "invalid" }, 400);
  }
  const parsed = planRequestSchema.safeParse(json);
  if (!parsed.success) return reply({ error: "invalid" }, 400);

  if (!(await allow(counterFromEnv(), visitorAddress(request.headers), limitsFromEnv()))) return reply({ error: "limited" }, 429);

  const outcome = await planWithClaude(parsed.data, request.signal);
  if (outcome.ok) return reply({ plan: outcome.plan });
  return outcome.reason === "busy" ? reply({ error: "limited" }, 429) : reply({ error: "unavailable" }, 502);
}
