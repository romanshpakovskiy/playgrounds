import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  // Тесты приложения и новых серверных модулей; e2e запускает Playwright отдельно.
  test: {
    include: ["app/**/*.test.ts", "lib/**/*.test.ts"],
  },
});
