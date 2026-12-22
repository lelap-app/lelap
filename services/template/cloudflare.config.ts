// The add-on template for Cloudflare's `cf` CLI. Rename the Worker; `pnpm run deploy` publishes it
// to <name>.<your-subdomain>.workers.dev.
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'lelap-addon-template',
    compatibilityDate: '2026-11-01',
    entrypoint: './src/index.ts',
  },
});
