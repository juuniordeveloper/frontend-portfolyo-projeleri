import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { PreferencesProvider } from "@/components/Preferences";
import { LANGUAGE_COOKIE, LOCAL_ONLY_COOKIE, readLanguage, readTheme, THEME_COOKIE } from "@/lib/preferences";
import { messages } from "@/lib/i18n";
import { SITE_NAME, siteUrl } from "@/lib/site";
import "./globals.css";

async function preferences() {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  return {
    language: readLanguage(jar.get(LANGUAGE_COOKIE)?.value, head.get("accept-language")),
    theme: readTheme(jar.get(THEME_COOKIE)?.value),
    localOnly: jar.get(LOCAL_ONLY_COOKIE)?.value === "1",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const { language } = await preferences();
  const { meta } = messages[language];
  return {
    metadataBase: siteUrl(),
    title: { default: meta.title, template: `%s, ${SITE_NAME}` },
    description: meta.description,
    applicationName: SITE_NAME,
    openGraph: { type: "website", siteName: SITE_NAME, title: meta.title, description: meta.description, locale: language === "tr" ? "tr_TR" : "en_GB" },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f7f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1b16" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { language, theme, localOnly } = await preferences();
  return (
    // Switching either preference changes these attributes in place, before the server is asked again.
    <html lang={language} data-theme={theme === "system" ? undefined : theme} suppressHydrationWarning>
      <body>
        <PreferencesProvider language={language} theme={theme} localOnly={localOnly}>
          {children}
        </PreferencesProvider>
      </body>
    </html>
  );
}
