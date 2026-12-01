import { defineConfig } from "vitest/config";
import * as path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
  resolve: {
    alias: [
      {
        find: "@/lib/db",
        replacement: path.resolve(import.meta.dirname, "./src/lib/db.ts"),
      },
      {
        find: "@/lib/resilience",
        replacement: path.resolve(import.meta.dirname, "./src/lib/resilience.ts"),
      },
      {
        find: "@/lib/wallet-analytics",
        replacement: path.resolve(import.meta.dirname, "./src/lib/wallet-analytics.ts"),
      },
      {
        find: "@/lib/goplus",
        replacement: path.resolve(import.meta.dirname, "./src/lib/goplus.ts"),
      },
      {
        find: "@/lib/contract-risk",
        replacement: path.resolve(import.meta.dirname, "./src/lib/contract-risk.ts"),
      },
      {
        find: "@/lib/utils",
        replacement: path.resolve(import.meta.dirname, "./src/lib/utils.ts"),
      },
      {
        find: "@/lib",
        replacement: path.resolve(import.meta.dirname, "./src/utils/index.ts"),
      },
      {
        find: "@",
        replacement: path.resolve(import.meta.dirname, "./src"),
      },
    ],
  },
});
