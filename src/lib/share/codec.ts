import { z } from "zod";
import type { Answer } from "@/lib/answer";
import { filterSchema, GRAINS, planSchema } from "@/lib/plan/schema";

/**
 * A shared report lives entirely in the link, after the #. Browsers never send that part to a server,
 * so sharing needs no upload and no account. Links come from strangers: everything decoded here is
 * size-limited and checked before use.
 */
const MAX_ENCODED = 400_000;
const MAX_DECODED = 4_000_000;
export const LONG_LINK = 8000;

/** Within a few thousand years of today. Dates further out make the browser's own formatting throw. */
const moment = z.number().min(-1e14).max(2.6e14);
const key = z.union([z.string().max(1000), z.number(), z.null()]);
const axis = z
  .object({ kind: z.enum(["time", "cycle", "bin", "number", "category"]), grain: z.enum(GRAINS).nullable(), step: z.number().positive().nullable() })
  .nullable();

const cardSchema = z.object({
  question: z.string().max(400),
  plan: planSchema,
  boardFilters: z.array(filterSchema).max(20),
  chart: z.enum(["number", "bar", "column", "line", "heatmap", "table"]),
  axis,
  seriesAxis: axis,
  unit: z.enum(["TRY", "USD", "EUR", "GBP", "percent"]).nullable(),
  /** Tuples keep the link short: [k, s, v, n]. */
  points: z.array(z.tuple([key, key, z.number().nullable(), z.number()])).max(5000),
  total: z.number().nullable(),
  groups: z.number(),
  partial: z.boolean(),
  anchor: moment.nullable(),
}).refine(({ axis: across, seriesAxis, points }) =>
  points.every(([k, s]) => (across?.kind !== "time" || moment.safeParse(k).success) && (seriesAxis?.kind !== "time" || moment.safeParse(s).success)),
);

const reportSchema = z.object({
  v: z.literal(1),
  title: z.string().max(200),
  source: z.string().max(300),
  rows: z.number().int().nonnegative(),
  created: moment,
  sample: z.boolean(),
  cards: z.array(cardSchema).min(1).max(30),
});

export interface ReportCard {
  question: string;
  answer: Answer;
}
export interface Report {
  title: string;
  source: string;
  rows: number;
  created: number;
  sample: boolean;
  cards: ReportCard[];
}

/** Seven significant digits are more than any chart shows, and they compress far better. */
const round = (value: number | null) => (value === null ? null : Number(value.toPrecision(7)));

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: GenericTransformStream, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    // Stops a small link from unpacking into gigabytes.
    if (size > limit) {
      await reader.cancel();
      throw new RangeError("Report is too large");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function encodeReport(report: Report): Promise<string> {
  const payload: z.input<typeof reportSchema> = {
    v: 1,
    title: report.title,
    source: report.source,
    rows: report.rows,
    created: report.created,
    sample: report.sample,
    cards: report.cards.map(({ question, answer }) => ({
      question,
      plan: answer.plan,
      boardFilters: answer.boardFilters,
      chart: answer.chart,
      axis: answer.axis,
      seriesAxis: answer.seriesAxis,
      unit: answer.unit,
      points: answer.points.map((point) => [point.k, point.s, round(point.v), point.n]),
      total: round(answer.total),
      groups: answer.groups,
      partial: answer.partial,
      anchor: answer.anchor,
    })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return toBase64Url(await pipe(bytes, new CompressionStream("deflate-raw"), Infinity));
}

/** Returns null for anything that is not a report this app made. */
export async function decodeReport(encoded: string): Promise<Report | null> {
  if (encoded.length === 0 || encoded.length > MAX_ENCODED || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const bytes = await pipe(fromBase64Url(encoded), new DecompressionStream("deflate-raw"), MAX_DECODED);
    const parsed = reportSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    return {
      ...parsed,
      cards: parsed.cards.map(({ question, points, ...answer }) => ({
        question,
        answer: { ...answer, points: points.map(([k, s, v, n]) => ({ k, s, v, n })), sql: "", ms: 0 },
      })),
    };
  } catch {
    return null;
  }
}
