import { defineConfig } from "vitest/config";

// Интеграционные тесты пишут в одну тестовую базу и очищают её: файлы выполняются по очереди.
export default defineConfig({
  test: {
    fileParallelism: false,
  },
});
