"use client";

import { filterLabel } from "@/lib/describe";
import type { Dataset } from "@/lib/data/types";
import type { Filter } from "@/lib/plan/schema";
import { Icon } from "../Icon";
import { usePreferences } from "../Preferences";
import styles from "./Workspace.module.css";

export function FilterBar({ dataset, filters, onChange }: { dataset: Dataset; filters: readonly Filter[]; onChange: (filters: Filter[]) => void }) {
  const { t } = usePreferences();
  return (
    <div className={styles.filters} role="group" aria-label={t.workspace.filters}>
      {filters.length === 0 ? (
        <p>{t.workspace.filterHint}</p>
      ) : (
        <>
          {filters.map((filter) => {
            const label = filterLabel(filter, dataset.anchor, t);
            return (
              <button key={`${filter.type}${filter.column}`} type="button" className={styles.filter} aria-label={t.workspace.removeFilter(label)} onClick={() => onChange(filters.filter((entry) => entry !== filter))}>
                {label}
                <Icon name="close" size={14} />
              </button>
            );
          })}
          {filters.length > 1 && (
            <button type="button" className={styles.clear} onClick={() => onChange([])}>
              {t.workspace.clearFilters}
            </button>
          )}
        </>
      )}
    </div>
  );
}
