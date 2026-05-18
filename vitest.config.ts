import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@": path.resolve(import.meta.dirname, "client", "src"),
    },
  },
  test: {
    globals: false,
    environment: "node",
    include: [
      "server/**/__tests__/**/*.test.ts",
      "tests/**/*.test.ts",
      "client/src/**/__tests__/**/*.test.ts",
    ],
    exclude: [
      "node_modules",
      "dist",
      "tests/e2e/**",
    ],
    testTimeout: 30_000,
  },
});
