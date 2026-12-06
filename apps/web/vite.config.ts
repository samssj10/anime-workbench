import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  build: { target: "es2022" },
  test: {
    name: "web",
    environment: "jsdom",
    // Playwright specs live in e2e/ and must not be collected by Vitest.
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
