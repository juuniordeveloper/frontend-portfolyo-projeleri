"use client";

import { useRef } from "react";
import { Icon } from "./Icon";
import ui from "./ui.module.css";

export function FileButton({ label, primary, disabled, onFile }: { label: string; primary?: boolean; disabled?: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={`${ui.button} ${primary ? ui.primary : ""}`} disabled={disabled} onClick={() => input.current?.click()}>
        <Icon name="file" />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept=".csv,.tsv,.txt,.xlsx,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so that choosing the same file again counts as a change.
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}
