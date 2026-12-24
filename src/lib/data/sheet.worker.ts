import readExcelFile, { type CellValue } from "read-excel-file/web-worker";
import { toCsv } from "./delimited";

export type SheetReply = { ok: true; csv: string; sheet: string; otherSheets: number } | { ok: false };

function cellText(value: CellValue | null | undefined): string | number | null {
  if (value === null || value === undefined) return null;
  // Excel stores wall-clock times; the reader returns them as UTC, which is what the engine expects.
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19).replace("T", " ");
  }
  return typeof value === "boolean" ? String(value) : (value as string | number);
}

self.onmessage = async (event: MessageEvent<File>) => {
  let reply: SheetReply;
  try {
    const sheets = await readExcelFile(event.data);
    // The first sheet is often a cover page, so the first one that holds a table is opened.
    const sheet = sheets.find((entry) => entry.data.length > 1 && entry.data.some((row) => row.filter((cell) => cell !== null).length > 1)) ?? sheets[0];
    if (!sheet) throw new Error("no sheets");
    const width = Math.max(...sheet.data.map((row) => row.length));
    const rows = sheet.data.map((row) => Array.from({ length: width }, (_, index) => cellText(row[index])));
    reply = { ok: true, csv: toCsv(rows), sheet: sheet.sheet, otherSheets: sheets.length - 1 };
  } catch {
    reply = { ok: false };
  }
  self.postMessage(reply);
};
