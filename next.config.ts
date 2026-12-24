import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const duckdb = JSON.parse(readFileSync(path.join(process.cwd(), "node_modules/@duckdb/duckdb-wasm/package.json"), "utf8")) as { version: string };

const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

/**
 * A worker does not inherit the page's policy; it follows the one sent with its own script. The
 * database worker holds the user's data, so it may load the engine from here and talk to nobody else.
 */
const workerPolicy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  env: { NEXT_PUBLIC_ENGINE_VERSION: duckdb.version },
  headers: async () => [
    { source: "/:path*", headers: security },
    // Other sites show this picture next to a link.
    { source: "/opengraph-image.png", headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }] },
    {
      source: "/duckdb/:path*",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        { key: "Content-Security-Policy", value: workerPolicy },
      ],
    },
    { source: "/duckdb/:version/duckdb-eh.wasm", headers: [{ key: "Content-Encoding", value: "br" }] },
    // Covers the spreadsheet worker, which is bundled with the rest of the scripts.
    { source: "/_next/static/:path*", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; script-src 'self'; connect-src 'self'" }] },
  ],
};

export default config;
