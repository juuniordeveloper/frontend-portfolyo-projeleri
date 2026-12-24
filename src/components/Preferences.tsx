"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useMemo, useState, type ReactNode } from "react";
import { messages, type Language, type Messages } from "@/lib/i18n";
import { LANGUAGE_COOKIE, LOCAL_ONLY_COOKIE, THEME_COOKIE, type Theme } from "@/lib/preferences";

interface Preferences {
  language: Language;
  t: Messages;
  theme: Theme;
  /** Never send a question to the server. */
  localOnly: boolean;
  setLanguage: (language: Language) => void;
  setTheme: (theme: Theme) => void;
  setLocalOnly: (localOnly: boolean) => void;
}

const Context = createContext<Preferences | null>(null);

function save(name: string, value: string) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax${secure}`;
}

export function PreferencesProvider(props: { language: Language; theme: Theme; localOnly: boolean; children: ReactNode }) {
  const router = useRouter();
  const [language, setLanguage] = useState(props.language);
  const [theme, setTheme] = useState(props.theme);
  const [localOnly, setLocalOnly] = useState(props.localOnly);

  const value = useMemo<Preferences>(
    () => ({
      language,
      t: messages[language],
      theme,
      localOnly,
      setLanguage(next) {
        save(LANGUAGE_COOKIE, next);
        document.documentElement.lang = next;
        setLanguage(next);
        // Brings the page title along.
        router.refresh();
      },
      setTheme(next) {
        save(THEME_COOKIE, next);
        if (next === "system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = next;
        setTheme(next);
      },
      setLocalOnly(next) {
        save(LOCAL_ONLY_COOKIE, next ? "1" : "0");
        setLocalOnly(next);
      },
    }),
    [language, theme, localOnly, router],
  );
  return <Context value={value}>{props.children}</Context>;
}

export function usePreferences(): Preferences {
  const value = use(Context);
  if (!value) throw new Error("usePreferences needs a PreferencesProvider");
  return value;
}
