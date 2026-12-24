/**
 * Takes the pictures in the README and the link preview from the running app:
 *   npm run build && npm start &
 *   node scripts/pictures.mjs http://localhost:3000
 */
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

const site = process.argv[2] ?? "http://localhost:3000";
const installed = "/opt/pw-browsers/chromium";
const browser = await chromium.launch(existsSync(installed) ? { executablePath: installed } : {});

async function open(path, options) {
  const context = await browser.newContext({ reducedMotion: "reduce", ...options });
  const page = await context.newPage();
  await page.goto(site + path);
  return page;
}
async function board(options) {
  const page = await open("/?sample=orders", options);
  await page.getByRole("article").nth(3).waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector("article[aria-busy=true]"));
  return page;
}

async function preview() {
  // The page's own policy would refuse the extra styles.
  const page = await open("/", { viewport: { width: 1200, height: 630 }, locale: "tr-TR", bypassCSP: true });
  await page.addStyleTag({
    content: `
      header { position: absolute; inset: 40px auto auto 56px; padding: 0 !important; background: none !important; }
      header > :not(:first-child), main > :not(:first-child), main + *, [class*=drop], [class*=samples], [class*=questions], [class*=caption] { display: none !important; }
      main { padding: 0 !important; }
      main > section { min-height: 630px !important; grid-template-columns: 440px 1fr !important; padding: 40px 48px 40px 56px; gap: 48px !important; }
      h1 { font-size: 82px !important; }
      [class*=lead] { font-size: 23px !important; }
      figure { grid-template-rows: auto 1fr auto !important; }`,
  });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: "src/app/opengraph-image.png" });
}

async function home() {
  const page = await open("/", { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2, locale: "en-GB", colorScheme: "dark" });
  await page.getByRole("button", { name: "Which day and hour are busy?" }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: "docs/home.png" });
}

async function answers() {
  const page = await board({ viewport: { width: 1440, height: 1180 }, deviceScaleFactor: 2, locale: "en-GB" });
  await page.getByLabel("Ask your data a question").fill("which product sold most last month?");
  await page.keyboard.press("Enter");
  await page.getByRole("article").nth(4).waitFor();
  await page.waitForFunction(() => !document.querySelector("article[aria-busy=true]"));
  await page.evaluate(() => document.activeElement?.blur());
  await page.screenshot({ path: "docs/board.png" });
}

await Promise.all([preview(), home(), answers()]);
await browser.close();
