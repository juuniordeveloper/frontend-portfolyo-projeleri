"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LANGUAGES, messages } from "@/lib/i18n";
import type { Theme } from "@/lib/preferences";
import { SITE_NAME, SOURCE_URL } from "@/lib/site";
import { Icon } from "./Icon";
import { usePreferences } from "./Preferences";
import styles from "./Header.module.css";
import ui from "./ui.module.css";

const NEXT_THEME: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };

export function Header({ children }: { children?: ReactNode }) {
  const { language, t, theme, setLanguage, setTheme } = usePreferences();
  return (
    <header className={styles.header}>
      <Link href="/" className={styles.logo} aria-label={t.header.home}>
        {SITE_NAME}
      </Link>
      <div className={styles.middle}>{children}</div>
      <div className={styles.tools}>
        <div className={ui.segments} role="group" aria-label={t.header.language}>
          {LANGUAGES.map((option) => (
            <button key={option} type="button" lang={option} aria-pressed={option === language} aria-label={`${option.toLocaleUpperCase("en")} ${messages[option].name}`} onClick={() => setLanguage(option)}>
              {option.toLocaleUpperCase("en")}
            </button>
          ))}
        </div>
        <button type="button" className={ui.icon} aria-label={`${t.header.themeLabel}: ${t.header.theme[theme]}`} title={t.header.theme[theme]} onClick={() => setTheme(NEXT_THEME[theme])}>
          <Icon name={theme === "light" ? "sun" : theme === "dark" ? "moon" : "system"} />
        </button>
        <a className={styles.source} href={SOURCE_URL} target="_blank" rel="noreferrer">
          {t.header.source}
        </a>
      </div>
    </header>
  );
}
