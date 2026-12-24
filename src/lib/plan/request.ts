import { z } from "zod";
import type { Dataset } from "@/lib/data/types";
import { isoDay } from "./dates";
import { planSchema } from "./schema";

/**
 * The whole conversation between the browser and the server. Only the question and the column names
 * and types are in it: no cell, no row count, no file name. The app shows this exact object to
 * anyone who asks what is being sent.
 */
export const MAX_QUESTION = 300;
export const MAX_REQUEST_COLUMNS = 100;
export const MAX_REQUEST_BYTES = 24_000;

export const planRequestSchema = z.strictObject({
  question: z.string().trim().min(1).max(MAX_QUESTION),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  columns: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(130),
        type: z.enum(["number", "date", "datetime", "text", "yes/no"]),
        use: z.enum(["measure", "dimension", "time", "id", "label"]),
      }),
    )
    .min(1)
    .max(MAX_REQUEST_COLUMNS),
});
export type PlanRequest = z.infer<typeof planRequestSchema>;

export const planReplySchema = z.object({ plan: planSchema.nullable() });
export type PlanFailure = "limited" | "unavailable";

export function buildPlanRequest(question: string, dataset: Pick<Dataset, "columns" | "anchor">): PlanRequest {
  return {
    question: question.trim().slice(0, MAX_QUESTION),
    today: dataset.anchor === null ? null : isoDay(dataset.anchor),
    columns: dataset.columns.slice(0, MAX_REQUEST_COLUMNS).map((column) => ({
      name: column.name,
      type: column.kind === "boolean" ? "yes/no" : column.kind === "date" && column.hasTime ? "datetime" : column.kind,
      use: column.role,
    })),
  };
}
