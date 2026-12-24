import { readFile } from "node:fs/promises";
import { expect, openSample, settled, test } from "./fixtures";

test("opens a million rows from the home page and answers a question", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Mağaza siparişleri/ }).click();
  await expect(page.getByText("1.000.000 satır, 9 sütun")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("article")).toHaveCount(4);
  await page.keyboard.press("/");
  await page.keyboard.type("geçen ay en çok hangi şehir satmış?");
  await page.keyboard.press("Enter");
  const card = page.getByRole("article", { name: "geçen ay en çok hangi şehir satmış?" });
  await expect(card).toContainText("İstanbul ilk sırada");
  await expect(page.getByLabel("Verine bir soru sor")).toHaveValue("");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Tablona soru sor." })).toBeVisible();
  await page.goForward();
  await expect(card).toBeVisible();
});

test("one click filters the whole board, a second one lifts it", async ({ page }) => {
  await openSample(page);
  const total = page.getByRole("article", { name: "Günlere ve saatlere göre satır sayısı" });
  const before = await total.textContent();
  await page.getByRole("button", { name: /^Moda .*süz$/ }).click();
  await expect(page.getByRole("button", { name: "İstasyon: Moda süzgecini kaldır" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Moda .*süz$/ })).toHaveAttribute("aria-pressed", "true");
  await expect(total).toContainText("İstasyon: Moda");
  await page.getByRole("button", { name: /^Bebek .*süz$/ }).focus();
  await page.keyboard.press("Enter");
  await expect(total).toContainText("İstasyon: Moda, Bebek");
  await page.getByRole("button", { name: "İstasyon: Moda, Bebek süzgecini kaldır" }).click();
  await settled(page);
  expect((await total.textContent())?.replace(/[\d.]+ ms/, "")).toBe(before?.replace(/[\d.]+ ms/, ""));
});

test("edits an answer without writing it again", async ({ page }) => {
  await openSample(page);
  const card = page.getByRole("article").nth(1);
  await card.getByRole("button", { name: "Düzenle" }).click();
  await card.getByLabel("Ne ölçülsün").selectOption({ label: "Mesafe" });
  await card.getByLabel("Hesap").selectOption({ label: "En büyük" });
  await expect(card).toContainText("İstasyon bazında en büyük Mesafe");
  await card.getByLabel("Neye göre").selectOption({ label: "Başlangıç" });
  await card.getByLabel("Dönem").selectOption({ label: "Çeyrek" });
  await expect(card).toContainText("Çeyrek bazında en büyük Mesafe");
  await card.getByRole("button", { name: "Tablo" }).click();
  await expect(card.getByRole("row")).toHaveCount(10);
  await card.getByRole("button", { name: "SQL", exact: true }).click();
  await expect(card.locator("pre")).toContainText(`max("Mesafe")`);
});

test("says which words it did not understand", async ({ page }) => {
  await openSample(page);
  const box = page.getByLabel("Verine bir soru sor");
  await box.fill("istasyonlara göre fevkalade mesafe");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article").first()).toContainText("Şu kısmı anlamadım: fevkalade.");
  await box.fill("bugün hava nasıl olsun istersin acaba");
  await box.fill("merhaba");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Bu soruyu verinle eşleştiremedim.")).toBeVisible();
  await expect(box).toHaveValue("merhaba");
});

test("scrolls and sorts every row", async ({ page }) => {
  await openSample(page);
  await page.getByRole("button", { name: "Tablo", exact: true }).first().click();
  const table = page.getByRole("region", { name: "Bütün satırlar" });
  await expect(table.getByRole("row").nth(1)).toContainText(/\d{2}\.\d{2}\.\d{4}/);
  await table.evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await expect(table.getByRole("cell", { name: "250.000", exact: true })).toBeVisible();
  await expect(table.getByRole("row").last()).toContainText(/\d{2}\.\d{2}\.\d{4}/);
  await table.getByRole("button", { name: "Süre" }).click();
  await expect(table.getByRole("columnheader", { name: "Süre" })).toHaveAttribute("aria-sort", "descending");
  const durations = table.getByRole("row").locator("td:last-child");
  await expect(durations.first()).toHaveText(/^\d+$/);
  const values = (await durations.allTextContents()).slice(0, 10).map(Number);
  expect(values).toEqual([...values].sort((a, b) => b - a));
});

test("saves an answer as CSV and as a picture", async ({ page }) => {
  await openSample(page);
  const card = page.getByRole("article").nth(1);
  const save = async (item: string) => {
    await card.getByRole("button", { name: "Kart işlemleri" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: item }).click()]);
    return { name: download.suggestedFilename(), content: await readFile(await download.path()) };
  };
  const csv = await save("CSV indir");
  expect(csv.name).toBe("İstasyon bazında satır sayısı.csv");
  expect(csv.content.toString()).toMatch(/^\uFEFFİstasyon;Satır sayısı\nKadıköy;\d+\n/);
  const png = await save("PNG indir");
  expect(png.name).toMatch(/\.png$/);
  expect(png.content.subarray(1, 4).toString()).toBe("PNG");
  expect(png.content.length).toBeGreaterThan(15_000);
});

test("reorders and removes cards with the keyboard", async ({ page }) => {
  await openSample(page);
  const titles = () => page.getByRole("article").getByRole("heading").allTextContents();
  const [first, second] = await titles();
  await page.getByRole("button", { name: "Kart işlemleri" }).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "CSV indir" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Kartı kaldır" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article").first()).toContainText(second ?? "");
  expect((await titles())[1]).toBe(first);
  await page.getByRole("button", { name: "Kart işlemleri" }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.getByRole("button", { name: "Kart işlemleri" }).first().click();
  await page.getByRole("menuitem", { name: "Kartı kaldır" }).click();
  await expect(page.getByRole("article")).toHaveCount(3);
});

test("switches language and theme, and remembers both", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Ask your spreadsheet." })).toBeVisible();
  await expect(page).toHaveTitle("Döküm: ask your spreadsheet");
  await page.getByRole("button", { name: /^Theme/ }).click();
  await page.getByRole("button", { name: /^Theme/ }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 27, 22)");
});
