// Step 4 of the developer guide: steps 1 and 2 as a Cloudflare Worker, for the `cf` CLI.
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: { name: 'classics', compatibilityDate: '2026-11-01', entrypoint: './worker.mjs' },
});
