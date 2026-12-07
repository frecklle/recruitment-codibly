import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Osobny config dla testow: przegladarka jest udawana (jsdom),
// a kazdy test dostaje czysty DOM.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    setupFiles: ["./tests/test-setup.ts"],
  },
});
