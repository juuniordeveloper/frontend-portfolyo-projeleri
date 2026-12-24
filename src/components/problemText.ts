import type { Notice, Problem } from "@/lib/board";
import type { Messages } from "@/lib/i18n";
import type { LoadProblem } from "@/lib/session";

export function problemText(problem: LoadProblem, t: Messages): string {
  if (problem === "engine") return t.loading.engineFailed;
  if (problem === "unreadable") return t.loading.fileFailed;
  return t.problems[problem];
}

export function answerProblemText(problem: Problem, t: Messages): string {
  switch (problem.code) {
    case "unknownColumn":
    case "notNumeric":
    case "badFilter":
      return t.answers[problem.code](problem.column);
    default:
      return t.answers[problem.code];
  }
}

export function noticeText(notice: Notice, t: Messages): string {
  return notice.type === "partly" ? t.answers.partly(notice.words.join(", ")) : t.answers[notice.type];
}
