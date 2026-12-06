import { defineConfig } from "vitest/config";

// Handlers are plain (Request, Env) => Response functions, so plain Node is enough (see DECISIONS 004).
export default defineConfig({
  test: { name: "gateway", environment: "node", include: ["src/**/*.test.ts"] },
});
