import { expect, openSample, test } from "./fixtures";

/** The second server, where Claude is switched on. Requests to it are answered here, never by the real API. */
const claude = `http://localhost:${Number(process.env.PORT ?? 3200) + 1}`;
const plan = {
  metric: { agg: "avg", column: "Süre" },
  dimension: { column: "Hava", grain: null },
  series: null,
  filters: [],
  transform: "none",
  sort: "desc",
  limit: 10,
  chart: "auto",
};

test("sends a hard question, and shows beforehand exactly what is sent", async ({ page }) => {
  let sent = "";
  await page.route("**/api/plan", async (route) => {
    sent = route.request().postData() ?? "";
    await route.fulfill({ json: { plan } });
  });
  await openSample(page, "rides", claude);
  const question = "insanlar yağmurdan kaçarken pedallara asılıyor mu?";
  await page.getByLabel("Verine bir soru sor").fill(question);
  await page.getByRole("button", { name: "Claude'a ne gider?" }).click();
  const promised = JSON.parse((await page.getByRole("dialog").locator("pre").textContent()) ?? "");
  await page.keyboard.press("Escape");
  await page.getByLabel("Verine bir soru sor").press("Enter");
  const card = page.getByRole("article", { name: question });
  await expect(card).toContainText("Hava bazında ortalama Süre");
  await expect(card).toContainText("Claude yorumladı");
  expect(JSON.parse(sent)).toEqual(promised);
  for (const cell of ["Kadıköy", "Güneşli", "Abone", "250"]) expect(sent).not.toContain(cell);
});

test("sends nothing when told to stay in the browser", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/plan", (route) => {
    calls += 1;
    return route.abort();
  });
  await openSample(page, "rides", claude);
  await page.getByRole("button", { name: "Claude'a ne gider?" }).click();
  await page.getByLabel("Yalnızca tarayıcıda çöz").check();
  await page.keyboard.press("Escape");
  await page.getByLabel("Verine bir soru sor").fill("istasyonlara göre fevkalade mesafe");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article").first()).toContainText("Şu kısmı anlamadım: fevkalade.");
  expect(calls).toBe(0);
});
