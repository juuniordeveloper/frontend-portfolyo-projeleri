// Copies DuckDB from node_modules into public/, so the app loads it from its own address and nothing
// else has to be allowed by the Content Security Policy. The WebAssembly file is 36 MB; compressing it
// here instead of on every request brings the download to about 6.5 MB on any host.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, "node_modules/@duckdb/duckdb-wasm");
const { version } = JSON.parse(readFileSync(path.join(source, "package.json"), "utf8"));
const target = path.join(root, "public/duckdb", version);

if (existsSync(path.join(target, "duckdb-eh.wasm"))) {
  console.log(`DuckDB ${version} is ready`);
} else {
  rmSync(path.join(root, "public/duckdb"), { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  copyFileSync(path.join(source, "dist/duckdb-browser-eh.worker.js"), path.join(target, "duckdb-browser-eh.worker.js"));
  const wasm = readFileSync(path.join(source, "dist/duckdb-eh.wasm"));
  const compressed = brotliCompressSync(wasm, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 5,
      [constants.BROTLI_PARAM_LGWIN]: 24,
      [constants.BROTLI_PARAM_SIZE_HINT]: wasm.length,
    },
  });
  // Served with "Content-Encoding: br" by next.config.ts.
  writeFileSync(path.join(target, "duckdb-eh.wasm"), compressed);
  console.log(`DuckDB ${version}: ${(wasm.length / 1e6).toFixed(1)} MB -> ${(compressed.length / 1e6).toFixed(1)} MB`);
}
