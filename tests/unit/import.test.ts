import { beforeAll, describe, expect, it } from "vitest";
import type { Engine } from "@/lib/data/engine";
import { importFile, ImportError, type ImportOptions } from "@/lib/data/import";
import { createTestEngine } from "../engine";

let engine: Engine;
beforeAll(async () => {
  engine = await createTestEngine();
});

const options: ImportOptions = {
  today: Date.UTC(2026, 11, 24),
  nameFor: (index) => `Sütun ${index + 1}`,
  readSheet: async () => {
    throw new Error("not a sheet");
  },
};
const load = (content: string | Uint8Array<ArrayBuffer>, name = "dosya.csv") => importFile(engine, new File([content], name), options);
const column = (dataset: Awaited<ReturnType<typeof load>>, name: string) => {
  const found = dataset.columns.find((entry) => entry.name === name);
  if (!found) throw new Error(`${name} missing from ${dataset.columns.map((entry) => entry.name).join(", ")}`);
  return found;
};

describe("Turkish Excel exports", () => {
  const csv = [
    "Sipariş No;Tarih;Şehir;Tutar;Adet;Ödendi",
    '00123;24.12.2026;İstanbul;"1.234,56 ₺";1.250;Evet',
    "00124;03.02.2026;Ankara;12,5 ₺;3;Hayır",
    '00125;01.11.2025;"Çankaya; Ankara";1.000.000,00 ₺;12;Evet',
  ].join("\r\n");

  it("reads decimal commas, thousands dots, currency and day-first dates", async () => {
    const dataset = await load(csv);
    expect(dataset.rows).toBe(3);
    expect(column(dataset, "Tutar")).toMatchObject({ kind: "number", unit: "TRY", min: 12.5, max: 1_000_000, role: "measure" });
    expect(column(dataset, "Tarih")).toMatchObject({ kind: "date", min: Date.UTC(2025, 10, 1), max: Date.UTC(2026, 11, 24), hasTime: false });
    expect(column(dataset, "Ödendi").kind).toBe("boolean");
    expect(dataset.notes).toContainEqual({ type: "decimalComma" });
  });

  it("reads 1.250 as one thousand two hundred fifty when the rest of the file uses decimal commas", async () => {
    expect(column(await load(csv), "Adet")).toMatchObject({ kind: "number", max: 1250, integer: true });
  });

  it("keeps leading zeros and quoted delimiters", async () => {
    const dataset = await load(csv);
    expect(column(dataset, "Sipariş No").kind).toBe("text");
    const rows = await engine.query(`SELECT "Sipariş No" AS a, "Şehir" AS b FROM data ORDER BY 1`);
    expect(rows).toEqual([
      { a: "00123", b: "İstanbul" },
      { a: "00124", b: "Ankara" },
      { a: "00125", b: "Çankaya; Ankara" },
    ]);
  });

  it("decodes windows-1254", async () => {
    // "Şehir;Sayı\nIğdır;5\nMuş;7" in windows-1254
    const bytes = new Uint8Array([0xde, 0x65, 0x68, 0x69, 0x72, 0x3b, 0x53, 0x61, 0x79, 0xfd, 0x0a, 0x49, 0xf0, 0x64, 0xfd, 0x72, 0x3b, 0x35, 0x0a, 0x4d, 0x75, 0xfe, 0x3b, 0x37]);
    const dataset = await load(bytes);
    expect(dataset.columns.map((entry) => entry.name)).toEqual(["Şehir", "Sayı"]);
    expect(column(dataset, "Şehir").values.map((entry) => entry.value).sort()).toEqual(["Iğdır", "Muş"]);
    expect(dataset.notes).toContainEqual({ type: "encoding", encoding: "windows-1254" });
  });
});

describe("other formats", () => {
  it("reads US numbers and month-first dates", async () => {
    const dataset = await load('date,amount\n12/24/2026,"$1,234.56"\n01/02/2026,"$99.10"\n03/15/2026,"$1,000,000.00"');
    expect(column(dataset, "amount")).toMatchObject({ kind: "number", unit: "USD", max: 1_000_000, min: 99.1 });
    expect(column(dataset, "date")).toMatchObject({ kind: "date", min: Date.UTC(2026, 0, 2) });
  });

  it("reads ISO timestamps and keeps the wall-clock time", async () => {
    const dataset = await load("at,n\n2026-05-01T10:30:00Z,1\n2026-05-01T12:00:00+03:00,2\n2026-05-02 08:15,3");
    expect(column(dataset, "at")).toMatchObject({ kind: "date", hasTime: true, min: Date.UTC(2026, 4, 1, 10, 30), max: Date.UTC(2026, 4, 2, 8, 15) });
  });

  it("does not mistake a plain decimal for a thousands separator", async () => {
    expect(column(await load("name,score\na,1.234\nb,2.5\nc,3.75"), "score")).toMatchObject({ max: 3.75, min: 1.234 });
  });

  it("reads tab-separated files, quoted newlines and a byte order mark", async () => {
    const dataset = await load('\uFEFFname\tnote\tn\nAyşe\t"iki\nsatır"\t1\nAli\t"a ""b"" c"\t2');
    expect(dataset.rows).toBe(2);
    expect(dataset.columns.map((entry) => entry.name)).toEqual(["name", "note", "n"]);
    const rows = await engine.query("SELECT note FROM data ORDER BY n");
    expect(rows.map((row) => row.note)).toEqual(["iki\nsatır", 'a "b" c']);
  });

  it("skips report titles above the header and blank lines", async () => {
    const dataset = await load("Aylık rapor;;\n;;\nŞehir;Ay;Satış\nİzmir;Ocak;10\n;;\nBursa;Ocak;20\n");
    expect(dataset.columns.map((entry) => entry.name)).toEqual(["Şehir", "Ay", "Satış"]);
    expect(dataset.rows).toBe(2);
  });

  it("names columns when there is no header and numbers repeated names", async () => {
    const headerless = await load("Ankara,5\nİzmir,7\nBursa,9");
    expect(headerless.columns.map((entry) => entry.name)).toEqual(["Sütun 1", "Sütun 2"]);
    expect(headerless.rows).toBe(3);
    const repeated = await load("id,tutar,Tutar,\n1,2,3,4\n5,6,7,8");
    expect(repeated.columns.map((entry) => entry.name)).toEqual(["id", "tutar", "Tutar 2", "Sütun 4"]);
  });

  it("reports cells it could not read instead of hiding them", async () => {
    const rows = Array.from({ length: 200 }, (_, index) => `s${index % 5},${index}.5`);
    rows[50] = "s0,on iki";
    const dataset = await load(`k,v\n${rows.join("\n")}`);
    expect(column(dataset, "v")).toMatchObject({ kind: "number", nulls: 1 });
    expect(dataset.notes).toContainEqual({ type: "unreadable", column: "v", count: 1 });
  });

  it("leaves a mixed column as text", async () => {
    expect(column(await load("k,v\na,1\nb,iki\nc,3\nd,dört"), "v").kind).toBe("text");
  });

  it("treats N/A and dashes as empty", async () => {
    expect(column(await load("k,v\na,1\nb,-\nc,N/A\nd,4"), "v")).toMatchObject({ kind: "number", nulls: 2 });
  });

  it("survives rows that are too short or too long", async () => {
    const dataset = await load("a,b,c\n1,2,3\n4,5\n6,7,8,9\n10,11,12");
    expect(dataset.rows).toBeGreaterThanOrEqual(3);
    expect(dataset.columns).toHaveLength(3);
  });

  it("copes with hostile column names", async () => {
    const dataset = await load('"x"" ; DROP TABLE data; --",\'); SELECT 1\n1,2\n3,4');
    expect(dataset.rows).toBe(2);
    expect(dataset.columns[0]?.name).toBe('x" ; DROP TABLE data; --');
  });
});

describe("numbers that are not amounts", () => {
  const lines = Array.from({ length: 30 }, (_, i) => `${i + 1},${1995 + i},${10 + i},${500 + i * 3}`);
  it("tells row numbers and years from quantities that happen to run in order", async () => {
    const dataset = await load(["#,Yıl,Adet,Müşteri No", ...lines].join("\n"));
    expect(dataset.columns.map((entry) => entry.role)).toEqual(["id", "dimension", "measure", "id"]);
  });
});

describe("rejected files", () => {
  const problem = async (content: string | Uint8Array<ArrayBuffer>) => {
    try {
      await load(content);
    } catch (error) {
      return error instanceof ImportError ? error.problem : error;
    }
    return "accepted";
  };
  it("explains what is wrong", async () => {
    expect(await problem("")).toBe("empty");
    expect(await problem("a,b,c\n")).toBe("empty");
    expect(await problem(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]))).toBe("oldExcel");
    expect(await problem(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3]))).toBe("notATable");
    expect(await problem(`${Array.from({ length: 201 }, (_, index) => `c${index}`).join(",")}\n${"1,".repeat(200)}1`)).toBe("tooManyColumns");
  });
  it("keeps the previous table when a new file fails", async () => {
    await load("a,b\n1,2\n3,4");
    await problem("");
    expect(await engine.query("SELECT count(*)::DOUBLE AS n FROM data")).toEqual([{ n: 2 }]);
  });
});
