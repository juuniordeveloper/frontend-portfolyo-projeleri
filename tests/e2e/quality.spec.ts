import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, openSample, settled, test } from "./fixtures";

async function violations(page: Page) {
  // Colours are measured at rest, not halfway through a transition.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(300);
  const { violations: found } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return found.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(" ")).join(", ")}`);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${colorScheme}`, () => {
    test.use({ colorScheme });
    test("home page", async ({ page }) => {
      await page.goto("/");
      await page.waitForTimeout(1500);
      expect(await violations(page)).toEqual([]);
    });
    test("board, editor and dialog", async ({ page }) => {
      await openSample(page);
      await page.getByRole("button", { name: /^Moda .*süz$/ }).click();
      await page.getByRole("button", { name: "Düzenle" }).first().click();
      await settled(page);
      expect(await violations(page)).toEqual([]);
      await page.getByRole("button", { name: "Paylaş" }).click();
      expect(await violations(page)).toEqual([]);
    });
    test("raw table", async ({ page }) => {
      await openSample(page);
      await page.getByRole("button", { name: "Tablo", exact: true }).first().click();
      await expect(page.getByRole("region", { name: "Bütün satırlar" }).getByRole("row").nth(1)).toContainText(/\d{4}/);
      expect(await violations(page)).toEqual([]);
    });
  });
}

test("sends strict security headers", async ({ request }) => {
  const page = await request.get("/");
  const policy = page.headers()["content-security-policy"] ?? "";
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("connect-src 'self';");
  expect(policy).toMatch(/script-src 'self' 'nonce-[\w+/=]+' 'strict-dynamic'/);
  expect(policy.split(";").find((rule) => rule.includes("script-src"))).not.toContain("unsafe");
  const again = await request.get("/");
  expect(again.headers()["content-security-policy"]).not.toBe(policy);
  expect(page.headers()).toMatchObject({ "x-content-type-options": "nosniff", "x-frame-options": "DENY", "cross-origin-opener-policy": "same-origin" });
  expect(page.headers()["x-powered-by"]).toBeUndefined();
});

test("sends them with every kind of page", async ({ request }) => {
  for (const [path, headers] of [
    ["/r", {}],
    ["/yok", {}],
    ["/yok.png", {}],
    ["/api/yok", {}],
    ["/", { purpose: "prefetch" }],
    ["/_next/static/yok.js", {}],
    ["/duckdb/yok", {}],
  ] as const) {
    const response = await request.get(path, { headers });
    expect(response.headers()["content-security-policy"], path).toContain("default-src 'none'");
    expect(response.headers()["x-content-type-options"], path).toBe("nosniff");
  }
});

test("the page and its database worker cannot send data to another site", async ({ page, request, problems }) => {
  await openSample(page);
  const outcome = await page.evaluate(async () => {
    const blocked: string[] = [];
    document.addEventListener("securitypolicyviolation", (event) => blocked.push(event.effectiveDirective));
    await fetch("https://example.com/").catch(() => undefined);
    navigator.sendBeacon("https://example.com/", "x");
    new Image().src = "https://example.com/x.png";
    await new Promise((resolve) => setTimeout(resolve, 300));
    return blocked;
  });
  expect(outcome).toEqual(expect.arrayContaining(["connect-src", "img-src"]));
  const [worker] = page.workers().filter((entry) => entry.url().includes("/duckdb/"));
  expect(worker).toBeDefined();
  expect(await worker?.evaluate(() => fetch("https://example.com/").then(() => "sent", () => "blocked"))).toBe("blocked");
  // The browser reports every attempt. Those reports are the point of this test, so they are not failures.
  expect(problems.length).toBeGreaterThan(0);
  problems.length = 0;
  const script = await request.get(worker?.url() ?? "");
  expect(script.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(script.headers()["cache-control"]).toContain("immutable");
});
