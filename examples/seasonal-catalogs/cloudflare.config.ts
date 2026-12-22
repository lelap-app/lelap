// The seasonal catalogs example for Cloudflare's `cf` CLI. Rename the Worker; `pnpm run deploy`
// publishes it to <name>.<your-subdomain>.workers.dev.
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'lelap-seasonal-catalogs',
    compatibilityDate: '2026-11-01',
    entrypoint: './src/index.ts',
  },
});
