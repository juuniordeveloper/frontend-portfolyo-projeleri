/**
 * Draws a film frame by frame in Chromium and hands the frames to ffmpeg.
 *
 *   node render.mjs kareler                 the whole film, without sound
 *   node render.mjs kareler --still 1.2,4   single frames as PNG, to look at
 *   node render.mjs kareler --draft         half the size, no motion blur
 *   node render.mjs formul --feed --from 6 --to 8   the part that differs in the 4:5 cut
 *   node render.mjs kareler --cues          when things happen, for the sound
 *
 * Fast movement gets real motion blur: a frame is the average of several moments while a camera's
 * shutter would have been open. Moments in which nothing moves are drawn once.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const here = import.meta.dirname;
const [film, ...flags] = process.argv.slice(2);
const flag = (name) => {
  const at = flags.indexOf(`--${name}`);
  return at < 0 ? null : (flags[at + 1] ?? true);
};
const draft = flags.includes("--draft");
const FPS = 30;
const SHUTTER = 0.5;
const SAMPLES = draft ? 1 : Number(flag("samples") ?? 8);
const WORKERS = Number(flag("workers") ?? 4);
const out = path.join(here, "out");
const built = path.join(here, ".build");
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [path.join(here, "src/main.js")],
  bundle: true,
  outdir: built,
  loader: { ".woff2": "file", ".png": "file" },
  format: "esm",
  logLevel: "error",
  alias: { "@": path.join(here, "../src") },
});
const types = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".png": "image/png" };
const page = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/main.css"><div id="stage"></div><script type="module" src="/main.js"></script>`;
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://x");
  if (pathname === "/") return response.end(page);
  const file = path.join(built, path.normalize(pathname));
  if (!file.startsWith(built) || !existsSync(file)) return response.writeHead(404).end();
  response.setHeader("content-type", types[path.extname(file)] ?? "application/octet-stream");
  response.end(await readFile(file));
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const installed = "/opt/pw-browsers/chromium";
async function open() {
  const browser = await chromium.launch({ args: ["--disable-gpu"], ...(existsSync(installed) && { executablePath: installed }) });
  const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: draft ? 0.5 : 1, locale: "tr-TR" });
  const tab = await context.newPage();
  tab.on("pageerror", (error) => console.error(String(error)));
  tab.on("console", (message) => message.type() === "error" && console.error(message.text()));
  await tab.goto(`http://127.0.0.1:${server.address().port}/?film=${film}${flags.includes("--feed") ? "&feed" : ""}`);
  await tab.waitForFunction(() => window.film);
  const session = await context.newCDPSession(tab);
  const shot = async (time, format = "jpeg") => {
    await tab.evaluate((t) => window.film.seek(t), time);
    const { data } = await session.send("Page.captureScreenshot", { format, ...(format === "jpeg" && { quality: 97 }), optimizeForSpeed: true });
    return Buffer.from(data, "base64");
  };
  return { browser, tab, shot };
}

const first = await open();
const duration = await first.tab.evaluate(() => window.film.duration);

if (flag("cues")) {
  writeFileSync(path.join(built, `${film}.json`), JSON.stringify(await first.tab.evaluate(() => ({ duration: window.film.duration, cues: window.film.cues }))));
} else if (flag("still")) {
  for (const time of String(flag("still")).split(",")) writeFileSync(path.join(out, `${film}-${time}.png`), await first.shot(Number(time), "png"));
} else {
  const from = Math.round(Number(flag("from") ?? 0) * FPS);
  const to = Math.round(Number(flag("to") ?? duration) * FPS);
  const total = to - from;
  // Short pieces, handed out as workers come free: some scenes take ten times longer than others.
  const PIECE = 16;
  const pieces = Array.from({ length: Math.ceil(total / PIECE) }, (_, index) => [index, from + index * PIECE, Math.min(to, from + (index + 1) * PIECE)]);
  const label = `${film}${flags.includes("--feed") ? "-feed" : ""}${draft ? "-draft" : ""}`;
  const name = (index) => path.join(built, `${label}-${String(index).padStart(3, "0")}.mkv`);
  const queue = [...pieces];
  const started = Date.now();
  await Promise.all(
    Array.from({ length: WORKERS }, async (_, worker) => {
      const { browser, shot } = worker === 0 ? first : await open();
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [index, start, end] = next;
        const blend = SAMPLES > 1 ? `tmix=frames=${SAMPLES},select='eq(mod(n,${SAMPLES}),${SAMPLES - 1})',setpts=N/(${FPS}*TB),` : "";
        const encoder = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
          "-vf", `scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p10le,${blend}format=yuv420p`, "-r", String(FPS), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:v", "libx264", "-preset", "veryfast", "-crf", "8", "-threads", "1", name(index)], { stdio: ["pipe", "inherit", "inherit"] });
        const closed = new Promise((resolve) => encoder.once("close", resolve));
        const write = (buffer) => new Promise((resolve) => (encoder.stdin.write(buffer) ? resolve() : encoder.stdin.once("drain", resolve)));
        for (let frame = start; frame < end; frame += 1) {
          const at = (sample) => (frame + (SHUTTER * sample) / SAMPLES) / FPS;
          const opening = await shot(at(0));
          const closing = SAMPLES > 1 ? await shot(at(SAMPLES - 1)) : opening;
          const still = opening.equals(closing);
          for (let sample = 0; sample < SAMPLES; sample += 1) {
            await write(still || sample === 0 ? opening : sample === SAMPLES - 1 ? closing : await shot(at(sample)));
          }
        }
        encoder.stdin.end();
        await closed;
      }
      if (worker > 0) await browser.close();
    }),
  );
  const list = path.join(built, `${label}.txt`);
  writeFileSync(list, pieces.map(([index]) => `file '${name(index)}'`).join("\n"));
  const target = path.join(built, `${label}.mkv`);
  await new Promise((resolve) => spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", target], { stdio: "inherit" }).once("close", resolve));
  console.log(`${film}: ${total} frames in ${Math.round((Date.now() - started) / 1000)} s`);
}
await first.browser.close();
server.close();
