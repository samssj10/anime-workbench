import { defineConfig } from "vitest/config";

// Each workspace package owns its vitest config; the root only fans out.
export default defineConfig({
  test: {
    projects: ["apps/*", "packages/*", "fixtures"],
  },
});
