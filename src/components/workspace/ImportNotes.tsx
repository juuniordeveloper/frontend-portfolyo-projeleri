"use client";

import { useState } from "react";
import type { ImportNote } from "@/lib/data/types";
import { formatCount } from "@/lib/format";
import type { Messages } from "@/lib/i18n";
import { Icon } from "../Icon";
import { usePreferences } from "../Preferences";
import ui from "../ui.module.css";
import styles from "./Workspace.module.css";

function noteText(note: ImportNote, t: Messages): string {
  switch (note.type) {
    case "encoding":
      return t.notes.encoding(note.encoding);
    case "unreadable":
      return t.notes.unreadable(note.column, formatCount(note.count, t.locale));
    case "skippedRows":
      return t.notes.skippedRows(formatCount(note.count, t.locale));
    case "sheet":
      return t.notes.sheet(note.sheet, note.others);
    default:
      return t.notes[note.type];
  }
}

/** What was changed or left out while reading the file. A wrong total should never be a surprise. */
export function ImportNotes({ notes }: { notes: readonly ImportNote[] }) {
  const { t } = usePreferences();
  const [open, setOpen] = useState(true);
  if (!open || notes.length === 0) return null;
  return (
    <aside className={styles.notes} aria-label={t.notes.title}>
      <ul>
        {notes.map((note, index) => (
          <li key={index}>{noteText(note, t)}</li>
        ))}
      </ul>
      <button type="button" className={ui.icon} aria-label={t.notes.dismiss} onClick={() => setOpen(false)}>
        <Icon name="close" />
      </button>
    </aside>
  );
}
