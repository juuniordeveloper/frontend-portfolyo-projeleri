import type { Unit } from "./types";

/**
 * Column type detection. Every file is read as text first and converted here, because generic CSV
 * readers take "1.234" for one-point-two and leave "1.234,56 ₺" as text.
 */
export type NumberFormat = "dot" | "comma";
export type DateFormat = "iso" | "dmy" | "mdy";

export type Guess =
  | { kind: "text" }
  | { kind: "boolean" }
  | { kind: "number"; format: NumberFormat; ambiguous: boolean; unit: Unit | null }
  | { kind: "date"; format: DateFormat; ambiguous: boolean };

/** Cells that mean "nothing here" in a number, date or yes/no column. */
export const EMPTY_WORDS = ["", "-", "null", "none", "nan", "na", "n/a", "#n/a", "#yok", "yok"] as const;

const isEmpty = (cell: string) => (EMPTY_WORDS as readonly string[]).includes(cell.trim().toLowerCase());

const UNIT_PATTERNS: [RegExp, Unit][] = [
  [/₺|\bTL\b|\bTRY\b/i, "TRY"],
  [/\$|\bUSD\b/i, "USD"],
  [/€|\bEUR\b/i, "EUR"],
  [/£|\bGBP\b/i, "GBP"],
  [/%/, "percent"],
];

/** Shared by the JS checks and the SQL conversion below, so both accept the same cells. */
const UNIT_SYMBOLS = "[₺$€£%]|TL|TRY|USD|EUR|GBP";
const stripUnits = (cell: string) => cell.replace(new RegExp(UNIT_SYMBOLS, "gi"), "").replace(/[\s\u00a0\u202f]/g, "");

const PLAIN = /^[+-]?\d+$/;
const DOT_DECIMAL = /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const COMMA_DECIMAL = /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/;

const ISO_DATE = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const LOCAL_DATE = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?:[T ]+\d{1,2}:\d{2}(?::\d{2})?(?: ?[AP]M)?)?$/i;

const TRUE_WORDS = ["true", "evet", "yes"];
const FALSE_WORDS = ["false", "hayır", "hayir", "no"];

/** Share of non-empty cells that must fit a type before the column is converted to it. */
export const MIN_MATCH = 0.95;

function share(cells: readonly string[], test: (cell: string) => boolean): number {
  return cells.length === 0 ? 0 : cells.filter(test).length / cells.length;
}

export function guessColumn(samples: readonly (string | null)[]): Guess {
  const cells = samples.filter((cell): cell is string => cell !== null && !isEmpty(cell)).map((cell) => cell.trim());
  if (cells.length === 0) return { kind: "text" };

  if (share(cells, (cell) => [...TRUE_WORDS, ...FALSE_WORDS].includes(cell.toLocaleLowerCase("tr"))) === 1) {
    return { kind: "boolean" };
  }
  if (share(cells, (cell) => ISO_DATE.test(cell)) >= MIN_MATCH) return { kind: "date", format: "iso", ambiguous: false };

  const parts = cells.map((cell) => LOCAL_DATE.exec(cell)).filter((match) => match !== null);
  if (parts.length / cells.length >= MIN_MATCH) {
    const dayFirst = parts.some((match) => Number(match[1]) > 12);
    const monthFirst = parts.some((match) => Number(match[3]) > 12);
    // Dots are only ever used day-first. With slashes and no day above 12, both readings are possible.
    const dotted = parts.some((match) => match[2] === ".");
    if (monthFirst && !dayFirst && !dotted) return { kind: "date", format: "mdy", ambiguous: false };
    return { kind: "date", format: "dmy", ambiguous: !dayFirst && !dotted };
  }

  // Codes, not amounts: leading zeros, phone numbers, and integers too long to store exactly.
  const looksLikeCode = (cell: string) => /^0\d+$/.test(cell) || /^\+\d{8,}$/.test(cell) || /^\d{16,}$/.test(cell);
  if (cells.some(looksLikeCode)) return { kind: "text" };

  const bare = cells.map(stripUnits);
  const unit = UNIT_PATTERNS.find(([pattern]) => share(cells, (cell) => pattern.test(cell)) >= 0.5)?.[1] ?? null;
  const dot = share(bare, (cell) => DOT_DECIMAL.test(cell));
  const comma = share(bare, (cell) => COMMA_DECIMAL.test(cell));
  if (Math.max(dot, comma) < MIN_MATCH) return { kind: "text" };
  if (dot === comma) {
    // "1.234" and "1,234" fit both. Plain integers do too, but there the format makes no difference.
    return { kind: "number", format: "dot", ambiguous: !bare.every((cell) => PLAIN.test(cell)), unit };
  }
  return { kind: "number", format: comma > dot ? "comma" : "dot", ambiguous: false, unit };
}

/**
 * Settles the ambiguous number columns using the rest of the file: a file writes all of its numbers the
 * same way, and a semicolon-separated file almost always comes from a decimal-comma locale.
 */
export function settleGuesses(guesses: readonly Guess[], delimiter: string): Guess[] {
  const numbers = guesses.filter((guess) => guess.kind === "number" && !guess.ambiguous);
  const votes = (format: NumberFormat) => numbers.filter((guess) => guess.kind === "number" && guess.format === format).length;
  const lean = votes("comma") - votes("dot");
  // Certain "dot" votes include plain integers, so they only count against a comma-separated file.
  const format: NumberFormat = votes("comma") > 0 && lean >= 0 ? "comma" : delimiter === ";" ? "comma" : "dot";
  return guesses.map((guess) =>
    guess.kind === "number" && guess.ambiguous ? { ...guess, format, ambiguous: false } : guess,
  );
}

const sqlList = (words: readonly string[]) => words.map((word) => `'${word.replaceAll("'", "''")}'`).join(", ");

/** SQL that converts one text column (already quoted) to the guessed type. Unreadable cells become NULL. */
export function conversionSql(column: string, guess: Guess): string {
  const cell = `CASE WHEN lower(trim(${column})) IN (${sqlList(EMPTY_WORDS)}) THEN NULL ELSE trim(${column}) END`;
  switch (guess.kind) {
    case "text":
      return `nullif(trim(${column}), '')`;
    case "boolean":
      return `CASE WHEN lower(${cell}) IN (${sqlList(TRUE_WORDS)}) THEN true WHEN lower(${cell}) IN (${sqlList(FALSE_WORDS)}) THEN false END`;
    case "number": {
      const bare = `regexp_replace(${cell}, '${UNIT_SYMBOLS}|[\\s\u00a0\u202f]', '', 'gi')`;
      const plain =
        guess.format === "dot" ? `replace(${bare}, ',', '')` : `replace(replace(${bare}, '.', ''), ',', '.')`;
      // TRY_CAST accepts "infinity" and hex-like text; the pattern keeps only real numbers.
      return `CASE WHEN regexp_full_match(${plain}, '[+-]?\\d+(\\.\\d+)?([eE][+-]?\\d+)?') THEN TRY_CAST(${plain} AS DOUBLE) END`;
    }
    case "date": {
      if (guess.format === "iso") {
        // The wall-clock time in the file is what people mean, so a zone suffix is dropped, not applied.
        const local = `regexp_replace(replace(replace(${cell}, '/', '-'), 'T', ' '), '(Z|[+-]\\d{2}:?\\d{2})$', '')`;
        const zoned = `CASE WHEN contains(${cell}, ':') THEN ${local} ELSE replace(replace(${cell}, '/', '-'), '.', '-') END`;
        return `TRY_CAST(${zoned} AS TIMESTAMP)`;
      }
      const dayMonth = guess.format === "dmy" ? "%d-%m" : "%m-%d";
      const formats = ["%Y", "%y"].flatMap((year) =>
        ["", " %H:%M", " %H:%M:%S", " %I:%M %p", " %I:%M:%S %p"].map((time) => `'${dayMonth}-${year}${time}'`),
      );
      const dashed = `regexp_replace(regexp_replace(${cell}, '[./]', '-', 'g'), '[T ]+', ' ', 'g')`;
      return `try_strptime(${dashed}, [${formats.join(", ")}])::TIMESTAMP`;
    }
  }
}
