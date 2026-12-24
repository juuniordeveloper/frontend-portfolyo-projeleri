import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Next.js swaps this for an error in client bundles; in Node it has nothing to do.
      "server-only": path.resolve(import.meta.dirname, "tests/empty.ts"),
    },
  },
  test: { include: ["tests/unit/**/*.test.ts"], testTimeout: 30_000 },
});
