import { defineConfig } from "vite";

// Library build: the standalone runtime is shipped as a single ES module with no framework code.
export default defineConfig({
  build: {
    lib: { entry: "src/index.ts", formats: ["es"], fileName: "player" },
    target: "es2022",
  },
});
