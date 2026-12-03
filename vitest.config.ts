import { defineConfig } from "vitest/config";

// Unit and rules tests only need Node; the React plugin lives in vite.config.ts.
export default defineConfig({
  test: {
    environment: "node",
    // The rules tests share one emulator, so run files one at a time.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
