import { expect, openSample, test } from "./fixtures";

test("a shared link opens the same answers without the file", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openSample(page);
  await page.getByRole("button", { name: /^Moda .*süz$/ }).click();
  const lead = await page.getByRole("article").nth(1).locator("p").first().textContent();
  await page.getByRole("button", { name: "Paylaş" }).click();
  await page.getByLabel("Başlık").fill("Aralık özeti");
  await page.getByRole("button", { name: "Bağlantıyı kopyala" }).click();
  await expect(page.getByRole("button", { name: "Bağlantı kopyalandı" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const requests: string[] = [];
  const visitor = await context.newPage();
  visitor.on("request", (request) => requests.push(request.url()));
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "Aralık özeti" })).toBeVisible();
  await expect(visitor.getByRole("article")).toHaveCount(4);
  await expect(visitor.getByRole("article").nth(1)).toContainText(lead ?? "-");
  await expect(visitor.getByText("Bu rapor uydurma örnek veriden hazırlandı.")).toBeVisible();
  // The results never reach the server, and the database is not needed to read them.
  const data = link.split("#")[1]?.slice(0, 40) ?? "-";
  expect(requests.filter((url) => new URL(url).pathname.includes("duckdb") || url.split("#")[0]?.includes(data))).toEqual([]);
});

test("a damaged link explains itself", async ({ page }) => {
  for (const hash of ["", "#abc", "#<script>alert(1)</script>"]) {
    await page.goto(`/r${hash}`);
    await expect(page.getByRole("heading", { name: "Bu bağlantı açılamıyor" })).toBeVisible();
  }
});
