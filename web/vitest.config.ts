import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    env: { DATABASE_URL: "file:./dev.db", NODE_ENV: "test" },
  },
});
