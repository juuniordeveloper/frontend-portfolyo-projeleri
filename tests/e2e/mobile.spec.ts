import { expect, openSample, settled, test } from "./fixtures";

test("fits a phone, from the home page to a shared board", async ({ page }) => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Dosya seç" })).toBeInViewport();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await openSample(page);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByText("Sütunlar").click();
  await page.getByRole("button", { name: /^Hava \d/ }).click();
  await expect(page.getByRole("article")).toHaveCount(5);
  await settled(page);
  await page.getByRole("button", { name: /^Güneşli .*süz$/ }).tap();
  await expect(page.getByRole("button", { name: "Hava: Güneşli süzgecini kaldır" })).toBeVisible();
  await page.getByRole("button", { name: "Tablo", exact: true }).first().tap();
  await expect(page.getByRole("region", { name: "Bütün satırlar" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Pano" }).tap();
  await page.getByRole("button", { name: "Paylaş" }).tap();
  const link = await page.getByRole("link", { name: "Yeni sekmede aç" }).getAttribute("href");
  await page.goto(link ?? "");
  await expect(page.getByRole("article")).toHaveCount(5);
  expect(await overflow()).toBeLessThanOrEqual(0);
});
