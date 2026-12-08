// Vitest for `@lelap/core`: the tests next to the source.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['src/**/*.test.ts'], setupFiles: ['test/setup.ts'] },
});
