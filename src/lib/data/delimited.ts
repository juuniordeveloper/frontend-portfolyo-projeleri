/** Reading the shape of a delimited file from its first few kilobytes. Pure functions, no engine needed. */

export type Delimiter = "," | ";" | "\t" | "|";
const DELIMITERS: readonly Delimiter[] = [";", "\t", "|", ","];

export interface Records {
  records: string[][];
  /** Physical line on which each record starts. Differs from its index when quoted cells contain newlines. */
  startLines: number[];
}

/** Splits text into records, honouring quoted cells with doubled quotes. */
export function parseRecords(text: string, delimiter: Delimiter, limit = Infinity): Records {
  const records: string[][] = [];
  const startLines: number[] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 0;
  let recordLine = 0;

  const endRecord = () => {
    record.push(cell);
    records.push(record);
    startLines.push(recordLine);
    record = [];
    cell = "";
  };

  for (let i = 0; i < text.length && records.length < limit; i++) {
    const char = text[i] as string;
    if (char === "\n") line++;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) {
      record.push(cell);
      cell = "";
    } else if (char === "\n") {
      endRecord();
      recordLine = line;
    } else if (char !== "\r") cell += char;
  }
  if (records.length < limit && (cell !== "" || record.length > 0)) endRecord();
  return { records, startLines };
}

function mode(values: number[]): { value: number; share: number } {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = 0;
  let bestCount = 0;
  for (const [value, count] of counts) if (count > bestCount) [best, bestCount] = [value, count];
  return { value: best, share: values.length ? bestCount / values.length : 0 };
}

/** Picks the delimiter that splits the most records into the same number of cells. */
export function detectDelimiter(text: string): Delimiter {
  let best: Delimiter = ",";
  let bestScore = 0;
  for (const delimiter of DELIMITERS) {
    const widths = parseRecords(text, delimiter, 60)
      .records.filter((record) => record.some((cell) => cell.trim() !== ""))
      .map((record) => record.length);
    const { value, share } = mode(widths);
    // Agreement matters most; width only breaks ties, so decimal commas do not outvote semicolons.
    const score = value > 1 ? share * 100 + Math.min(value, 50) / 50 : 0;
    if (score > bestScore) [best, bestScore] = [delimiter, score];
  }
  return best;
}

export interface Layout {
  /** Physical lines before the first data row. */
  skipLines: number;
  headers: string[];
  generatedHeader: boolean;
}

const LOOKS_LIKE_DATA = /^[\s₺$€£%+-]*\d[\d.,:/\s-]*(?:%|₺|\$|€|£|TL)?$/;

/**
 * Finds the header row. Exported reports often start with a title or blank lines, so the header is the
 * first row about as wide as the rest. A row containing numbers or dates is data, not a header.
 */
export function detectLayout({ records, startLines }: Records, nameFor: (index: number) => string): Layout {
  const filled = records.map((record) => record.filter((cell) => cell.trim() !== "").length);
  const width = Math.max(1, mode(records.map((record) => record.length)).value);
  const typical = mode(filled.filter((count) => count > 0)).value;
  let headerIndex = filled.findIndex((count) => count > 0 && count >= Math.min(typical, width) * 0.6);
  if (headerIndex < 0) headerIndex = 0;
  const candidate = records[headerIndex] ?? [];
  const generatedHeader = candidate.some((cell) => LOOKS_LIKE_DATA.test(cell.trim()) && !/^(19|20)\d{2}$/.test(cell.trim()));

  const columnCount = Math.max(width, candidate.length);
  const names = Array.from({ length: columnCount }, (_, index) =>
    generatedHeader ? "" : (candidate[index] ?? "").replace(/^\uFEFF/, ""),
  );
  return {
    headers: uniqueNames(names, nameFor),
    generatedHeader,
    skipLines: generatedHeader
      ? (startLines[headerIndex] ?? 0)
      : (startLines[headerIndex + 1] ?? (startLines[headerIndex] ?? 0) + 1),
  };
}

/** Trims names, fills in empty ones and numbers repeats: "Tutar", "Tutar 2". */
export function uniqueNames(names: readonly string[], nameFor: (index: number) => string): string[] {
  const seen = new Set<string>();
  return names.map((name, index) => {
    const base = name.replace(/\s+/g, " ").trim().slice(0, 120) || nameFor(index);
    let unique = base;
    // The engine compares column names without case, so "id" and "ID" would collide.
    for (let n = 2; seen.has(unique.toLowerCase()); n++) unique = `${base} ${n}`;
    seen.add(unique.toLowerCase());
    return unique;
  });
}

export interface Decoded {
  encoding: "utf-8" | "windows-1254" | "utf-16le" | "utf-16be";
}

/** Old Turkish Excel exports are windows-1254. Bytes that are not valid UTF-8 give them away. */
export function detectEncoding(bytes: Uint8Array, complete: boolean): Decoded["encoding"] {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  try {
    // stream: a sample may end in the middle of a character, which is not an error.
    new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: !complete });
    return "utf-8";
  } catch {
    return "windows-1254";
  }
}

/** Writes rows as CSV. Used to hand spreadsheets to the engine and for downloads. */
export function toCsv(rows: readonly (readonly (string | number | null)[])[], delimiter: "," | ";" = ","): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = cell === null ? "" : String(cell);
          return text.includes(delimiter) || /["\n\r\t]/.test(text) || text !== text.trim() ? `"${text.replaceAll('"', '""')}"` : text;
        })
        .join(delimiter),
    )
    .join("\n");
}
