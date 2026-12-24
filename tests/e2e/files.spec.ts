import { expect, makeXlsx, openFile, settled, test, windows1254 } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

const CITIES = ["İstanbul", "Ankara", "İzmir", "Muğla"];
const turkish = ["Tarih;Şehir;Tutar"]
  .concat(Array.from({ length: 40 }, (_, i) => `${String((i % 28) + 1).padStart(2, "0")}.${String((i % 12) + 1).padStart(2, "0")}.2025;${CITIES[i % 4]};1.${String(100 + i)},50 ₺`))
  .join("\r\n");

test("opens an old Turkish Excel export and adds it up right", async ({ page }) => {
  await openFile(page, "satış.csv", windows1254(turkish.replaceAll("₺", "TL")));
  await expect(page.getByText("40 satır, 3 sütun")).toBeVisible();
  await expect(page.getByText("Harfler windows-1254 kodlamasından çevrildi.")).toBeVisible();
  await page.getByLabel("Verine bir soru sor").fill("toplam tutar");
  await page.keyboard.press("Enter");
  // 40 × 1.100,50 + (0 + 1 + … + 39) = 44.800
  await expect(page.getByRole("article", { name: "toplam tutar" })).toContainText("₺44.800");
  await expect(page.getByRole("button", { name: /^Muğla .*süz$/ })).toBeVisible();
});

test("opens an Excel workbook and skips the cover sheet", async ({ page }) => {
  const rows = Array.from({ length: 30 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)), CITIES[i % 4] as string, 10 + i]);
  const file = makeXlsx({ Kapak: [["2026 satış raporu"]], Satışlar: [["Tarih", "Şehir", "Adet"], ...rows] });
  await openFile(page, "rapor.xlsx", file, "application/octet-stream");
  await expect(page.getByText("30 satır, 3 sütun")).toBeVisible();
  await expect(page.getByText('"Satışlar" sayfası açıldı. Dosyada 1 sayfa daha var.')).toBeVisible();
  await page.getByLabel("Verine bir soru sor").fill("toplam adet");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article", { name: "toplam adet" })).toContainText("735");
  await page.getByRole("button", { name: "Tablo", exact: true }).first().click();
  await expect(page.getByRole("cell", { name: "01.01.2026" })).toBeVisible();
});

test("shows hostile cells and headers as plain text", async ({ page }) => {
  const evil = `<img src=x onerror="window.hacked=1">`;
  const csv = [`"${evil.replaceAll('"', '""')}",Tutar,"a"";DROP TABLE data;--"`].concat(Array.from({ length: 12 }, (_, i) => `"${i % 2 ? "<script>window.hacked=1</script>" : "'; DROP TABLE data; --"}",${i},x${i % 3}`)).join("\n");
  await openFile(page, "x<b>.csv", Buffer.from(csv));
  await expect(page.getByText("12 satır, 3 sütun")).toBeVisible();
  await settled(page);
  await page.getByRole("button", { name: /^'; DROP TABLE data; -- .*süz$/ }).first().click();
  await settled(page);
  await page.getByRole("button", { name: "Tablo", exact: true }).first().click();
  await expect(page.getByText("Süzgece uyan 6 satır")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
});

for (const [what, name, content, message] of [
  ["a picture", "foto.csv", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3]), /bir tablo değil/],
  ["an empty file", "bos.csv", Buffer.from(""), /veri satırı yok/],
  ["a header without rows", "baslik.csv", Buffer.from("a,b,c\n"), /veri satırı yok/],
  ["an old .xls", "eski.xls", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]), /Eski Excel biçimi/],
  ["a broken workbook", "bozuk.xlsx", Buffer.from("PK\x03\x04 not really a zip", "latin1"), /Excel dosyası açılamadı/],
] as const) {
  test(`explains what is wrong with ${what} and lets you try again`, async ({ page }) => {
    await openFile(page, name, content);
    // Next.js announces page changes in an alert region of its own.
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(message);
    await openFile(page, "iyi.csv", Buffer.from("şehir,tutar\nAnkara,5\nİzmir,7\n"));
    await expect(page.getByText("2 satır, 2 sütun")).toBeVisible();
  });
}

test("accepts a file dropped on the page and keeps the board when the next one is bad", async ({ page }) => {
  const drop = (name: string, text: string) =>
    page.evaluate(
      ([fileName, content]) => {
        const data = new DataTransfer();
        data.items.add(new File([content as string], fileName as string));
        for (const type of ["dragenter", "dragover", "drop"]) window.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
      },
      [name, text],
    );
  // The page only listens once its script has run, which a person never outruns but a test can.
  await expect(async () => {
    await drop("ilk.csv", "şehir,tutar\nAnkara,5\nİzmir,7\n");
    await expect(page).toHaveURL(/\?file/, { timeout: 4000 });
  }).toPass();
  await expect(page.getByText("ilk.csv")).toBeVisible();
  await drop("kotu.csv", "\u0000\u0001\u0002");
  await expect(page.getByRole("alert").filter({ hasText: "bir tablo değil" })).toBeVisible();
  await expect(page.getByText("ilk.csv")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Ankara .*süz$/ }).first()).toBeVisible();
});
