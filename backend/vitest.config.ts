import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // chargerReservations.ts czyta DATABASE_URL przy imporcie. W testach baza i tak
    // jest podmieniona na atrape, wiec wystarczy dowolny poprawny connection string.
    env: {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
    },
  },
});
