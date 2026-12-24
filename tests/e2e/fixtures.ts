import { test as base, expect, type Page } from "@playwright/test";
import { deflateRawSync } from "node:zlib";

/** Every test fails on a console error, an uncaught exception, a blocked resource or a request to another site. */
export const test = base.extend<{ quiet: void; problems: string[] }>({
  problems: async ({}, provide) => provide([]),
  quiet: [
    async ({ page, baseURL, problems }, provide) => {
      page.on("console", (message) => {
        if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
      });
      page.on("pageerror", (error) => problems.push(String(error)));
      page.context().on("request", (request) => {
        const url = new URL(request.url());
        if (["blob:", "data:"].includes(url.protocol)) return;
        if (url.hostname !== new URL(baseURL ?? "").hostname) problems.push(`request to ${url.host}`);
      });
      await provide();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** The board with its first four answers on it. */
export async function openSample(page: Page, sample: "orders" | "rides" = "rides", path = "") {
  await page.goto(`${path}/?sample=${sample}`);
  await expect(page.getByRole("article")).toHaveCount(4, { timeout: 30_000 });
  await settled(page);
}

export async function settled(page: Page) {
  await expect(page.locator("article[aria-busy=true]")).toHaveCount(0);
}

export async function openFile(page: Page, name: string, buffer: Buffer, mimeType = "text/csv") {
  await page.locator("input[type=file]").first().setInputFiles({ name, mimeType, buffer });
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (data: Buffer) => (data.reduce((crc, byte) => (CRC[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** A minimal .xlsx: a zip with the few files Excel insists on. */
export function makeXlsx(sheets: Record<string, (string | number | Date)[][]>): Buffer {
  const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const cell = (value: string | number | Date) =>
    value instanceof Date
      ? `<c s="1"><v>${value.getTime() / 86_400_000 + 25_569}</v></c>`
      : typeof value === "number"
        ? `<c><v>${value}</v></c>`
        : `<c t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
  const names = Object.keys(sheets);
  const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pack = "http://schemas.openxmlformats.org/package/2006";
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${pack}/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${doc}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook ${main} xmlns:r="${doc}"><sheets>${names.map((name, i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pack}/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${doc}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rIdS" Type="${doc}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet ${main}><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  names.forEach((name, i) => {
    const rows = (sheets[name] ?? []).map((row, r) => `<row r="${r + 1}">${row.map((value, c) => cell(value).replace("<c", `<c r="${String.fromCharCode(65 + c)}${r + 1}"`)).join("")}</row>`);
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet ${main}><sheetData>${rows.join("")}</sheetData></worksheet>`;
  });

  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>${text}`);
    const data = deflateRawSync(raw);
    const label = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(label.length, 22);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), common, label, data);
    const entry = Buffer.alloc(16);
    entry.writeUInt32LE(offset, 12);
    // The central entry has the same fields plus "made by" in front.
    directory.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, entry.subarray(2), label);
    offset += 30 + label.length + data.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(Object.keys(files).length, 4);
  end.writeUInt16LE(Object.keys(files).length, 6);
  end.writeUInt32LE(central.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, central, Buffer.from("PK\x05\x06", "latin1"), end]);
}

/** The bytes old Turkish Excel writes. Node can read this encoding but not write it. */
export function windows1254(text: string): Buffer {
  const special: Record<string, number> = { Ğ: 0xd0, İ: 0xdd, Ş: 0xde, ğ: 0xf0, ı: 0xfd, ş: 0xfe };
  return Buffer.from([...text].map((char) => special[char] ?? (char.charCodeAt(0) & 0xff)));
}
