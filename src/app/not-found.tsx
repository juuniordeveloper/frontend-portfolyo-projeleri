"use client";

import Link from "next/link";
import { Header } from "@/components/Header";
import { usePreferences } from "@/components/Preferences";
import styles from "@/components/report/Report.module.css";

export default function NotFound() {
  const { t } = usePreferences();
  return (
    <>
      <Header />
      <main className={styles.main}>
        <div className={styles.broken}>
          <h1>{t.error.notFound}</h1>
          <p>
            <Link href="/">{t.error.home}</Link>
          </p>
        </div>
      </main>
    </>
  );
}
