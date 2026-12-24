import type { Language } from "./i18n";

/** Choices are kept in cookies so the first page already arrives in the right language and colours. */
export type Theme = "system" | "light" | "dark";
export const LANGUAGE_COOKIE = "dokum-language";
export const THEME_COOKIE = "dokum-theme";
export const LOCAL_ONLY_COOKIE = "dokum-local-only";

export function readTheme(cookie: string | undefined): Theme {
  return cookie === "light" || cookie === "dark" ? cookie : "system";
}

/** A saved choice wins. Otherwise Turkish, unless the browser asks for something else first. */
export function readLanguage(cookie: string | undefined, acceptLanguage: string | null): Language {
  if (cookie === "tr" || cookie === "en") return cookie;
  const first = acceptLanguage?.split(",")[0]?.trim().toLowerCase();
  return !first || first === "*" || first.startsWith("tr") ? "tr" : "en";
}
