import { quoteName, quoteText, TABLE } from "@/lib/plan/compile";
import { detectDelimiter, detectEncoding, detectLayout, parseRecords } from "./delimited";
import type { Engine } from "./engine";
import { conversionSql, guessColumn, settleGuesses, type Guess } from "./infer";
import { anchorFor, profileTable } from "./profile";
import type { ColumnKind, Dataset, ImportNote, Unit } from "./types";

export const MAX_FILE_BYTES = 300 * 1024 * 1024;
export const MAX_SHEET_BYTES = 40 * 1024 * 1024;
const MAX_COLUMNS = 200;
const SAMPLE_BYTES = 256 * 1024;
const SAMPLE_ROWS = 4000;
/** A few unreadable cells become empty and are reported. More than this and the column stays text. */
const MAX_UNREADABLE = 0.02;

export type ImportProblem = "tooLarge" | "sheetTooLarge" | "empty" | "tooManyColumns" | "notATable" | "oldExcel" | "badSheet";

export class ImportError extends Error {
  constructor(readonly problem: ImportProblem) {
    super(problem);
    this.name = "ImportError";
  }
}

/** Reads a spreadsheet into CSV text off the main thread. Injected so tests can run without a Worker. */
export type SheetReader = (file: File) => Promise<{ csv: string; sheet: string; otherSheets: number }>;

export interface ImportOptions {
  today: number;
  /** Name for a column without one: "Sütun 3". */
  nameFor: (index: number) => string;
  readSheet: SheetReader;
}

const STAGING = "staging";
const FILE = "upload.csv";

export async function importFile(engine: Engine, file: File, options: ImportOptions): Promise<Dataset> {
  const started = performance.now();
  if (file.size === 0) throw new ImportError("empty");
  if (file.size > MAX_FILE_BYTES) throw new ImportError("tooLarge");

  const head = new Uint8Array(await file.slice(0, SAMPLE_BYTES).arrayBuffer());
  const notes: ImportNote[] = [];
  let text: string;
  let fromSheet = false;

  if (head[0] === 0x50 && head[1] === 0x4b) {
    if (file.size > MAX_SHEET_BYTES) throw new ImportError("sheetTooLarge");
    const { csv, sheet, otherSheets } = await options.readSheet(file);
    if (otherSheets > 0) notes.push({ type: "sheet", sheet, others: otherSheets });
    text = csv;
    fromSheet = true;
    await engine.registerText(FILE, csv);
  } else if (head[0] === 0xd0 && head[1] === 0xcf) {
    throw new ImportError("oldExcel");
  } else {
    const encoding = detectEncoding(head, head.length === file.size);
    text = new TextDecoder(encoding).decode(head);
    if (encoding === "utf-8" && !text.includes("\0")) await engine.registerFile(FILE, file);
    else if (encoding !== "utf-8") {
      const whole = new TextDecoder(encoding).decode(await file.arrayBuffer());
      await engine.registerText(FILE, whole);
      notes.push({ type: "encoding", encoding });
    }
    // Binary files (images, PDFs) decode to something, but never without control characters.
    if (/[\0-\x08\x0e-\x1a]/.test(text)) throw new ImportError("notATable");
  }

  try {
    const { table, delimiter } = await stage(engine, text, fromSheet, options.nameFor, notes);
    const columns = await convert(engine, table, delimiter, fromSheet, notes);
    const profile = await profileTable(engine, columns);
    return {
      id: crypto.randomUUID(),
      name: file.name,
      ...profile,
      anchor: anchorFor(profile.columns, options.today),
      notes,
      sample: null,
      loadMs: performance.now() - started,
    };
  } finally {
    await engine.query(`DROP TABLE IF EXISTS ${STAGING}`);
    await engine.drop(FILE);
  }
}

/** Loads every cell as text into a staging table with columns c0, c1, … */
async function stage(engine: Engine, text: string, fromSheet: boolean, nameFor: (index: number) => string, notes: ImportNote[]) {
  const delimiter = fromSheet ? "," : detectDelimiter(text);
  const layout = detectLayout(parseRecords(text, delimiter, 200), nameFor);
  if (layout.headers.length > MAX_COLUMNS) throw new ImportError("tooManyColumns");
  if (layout.generatedHeader) notes.push({ type: "generatedHeader" });

  const columns = layout.headers.map((_, index) => `'c${index}': 'VARCHAR'`).join(", ");
  const load = () =>
    engine.query(`CREATE OR REPLACE TABLE ${STAGING} AS SELECT * FROM read_csv('${FILE}',
      auto_detect = false, columns = {${columns}}, delim = ${quoteText(delimiter)}, quote = '"', escape = '"',
      header = false, skip = ${layout.skipLines}, null_padding = true, ignore_errors = true, store_rejects = true,
      strict_mode = false, parallel = false)`);
  await engine.query("DROP TABLE IF EXISTS reject_errors; DROP TABLE IF EXISTS reject_scans");
  await load();

  // Blank lines carry no data and would only inflate the row count.
  const allNull = layout.headers.map((_, index) => `nullif(trim(c${index}), '') IS NULL`).join(" AND ");
  await engine.query(`DELETE FROM ${STAGING} WHERE ${allNull}`);
  const [{ rows = 0 } = {}] = await engine.query(`SELECT count(*)::DOUBLE AS rows FROM ${STAGING}`);
  if (Number(rows) === 0) throw new ImportError("empty");

  const [{ skipped = 0 } = {}] = await engine.query("SELECT count(DISTINCT line)::DOUBLE AS skipped FROM reject_errors");
  if (Number(skipped) > 0) notes.push({ type: "skippedRows", count: Number(skipped) });
  return { table: { headers: layout.headers, rows: Number(rows) }, delimiter };
}

/** Works out each column's type and builds the final table, falling back to text where a type does not fit. */
async function convert(
  engine: Engine,
  table: { headers: string[]; rows: number },
  delimiter: string,
  fromSheet: boolean,
  notes: ImportNote[],
): Promise<{ name: string; kind: ColumnKind; unit: Unit | null }[]> {
  // Rows from the whole file, not just the top: the first page of a report is rarely typical.
  const every = Math.max(1, Math.floor(table.rows / SAMPLE_ROWS));
  const samples = await engine.query(
    `SELECT * EXCLUDE (rowid_) FROM (SELECT *, rowid AS rowid_ FROM ${STAGING}) WHERE rowid_ % ${every} = 0 LIMIT ${SAMPLE_ROWS * 2}`,
  );
  const guesses = settleGuesses(
    table.headers.map((_, index) => guessColumn(samples.map((row) => (row[`c${index}`] ?? null) as string | null))),
    fromSheet ? "," : delimiter,
  );

  const final = await Promise.all(guesses.map((guess, index) => verify(engine, `c${index}`, guess)));
  for (const [index, { guess, unreadable }] of final.entries()) {
    if (guess.kind !== "text" && unreadable > 0) {
      notes.push({ type: "unreadable", column: table.headers[index] as string, count: unreadable });
    }
  }
  if (!fromSheet && final.some(({ guess }) => guess.kind === "number" && guess.format === "comma")) {
    notes.push({ type: "decimalComma" });
  }

  const select = final
    .map(({ guess }, index) => `${conversionSql(`c${index}`, guess)} AS ${quoteName(table.headers[index] as string)}`)
    .join(",\n  ");
  await engine.query(`CREATE OR REPLACE TABLE ${TABLE} AS SELECT\n  ${select}\nFROM ${STAGING}`);
  return final.map(({ guess }, index) => ({
    name: table.headers[index] as string,
    kind: guess.kind,
    unit: guess.kind === "number" ? guess.unit : null,
  }));
}

async function unreadableCount(engine: Engine, column: string, guess: Guess): Promise<{ filled: number; unreadable: number }> {
  const text = conversionSql(column, { kind: "text" });
  // Cells such as "-" or "N/A" are meant to be empty, so they are not failures.
  const meant = `lower(trim(${column})) NOT IN ('-', 'null', 'none', 'nan', 'na', 'n/a', '#n/a', '#yok', 'yok')`;
  const [row = {}] = await engine.query(
    `SELECT count(*) FILTER (${text} IS NOT NULL AND ${meant})::DOUBLE AS filled,
      count(*) FILTER (${text} IS NOT NULL AND ${meant} AND (${conversionSql(column, guess)}) IS NULL)::DOUBLE AS unreadable
    FROM ${STAGING}`,
  );
  return { filled: Number(row.filled ?? 0), unreadable: Number(row.unreadable ?? 0) };
}

/** Tries the guess on every row. The sample decided the type; the whole column has to agree. */
async function verify(engine: Engine, column: string, guess: Guess): Promise<{ guess: Guess; unreadable: number }> {
  if (guess.kind === "text") return { guess, unreadable: 0 };
  let best = guess;
  let { filled, unreadable } = await unreadableCount(engine, column, guess);
  if (guess.kind === "date" && guess.ambiguous && unreadable > 0) {
    const flipped: Guess = { ...guess, format: guess.format === "dmy" ? "mdy" : "dmy" };
    const other = await unreadableCount(engine, column, flipped);
    if (other.unreadable < unreadable) [best, unreadable, filled] = [flipped, other.unreadable, other.filled];
  }
  return filled > 0 && unreadable / filled <= MAX_UNREADABLE
    ? { guess: best, unreadable }
    : { guess: { kind: "text" }, unreadable: 0 };
}
