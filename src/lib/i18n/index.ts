import { en } from "./en";
import { tr, type Messages } from "./tr";

export type Language = "tr" | "en";
export type { Messages };
export const LANGUAGES: readonly Language[] = ["tr", "en"];
export const messages: Record<Language, Messages> = { tr, en };
