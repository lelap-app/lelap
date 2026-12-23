// The sync Worker for Cloudflare's `cf` CLI. It stores sealed messages and never sees keys or
// plaintext. `--mode staging` deploys lelap-sync-staging (main), no mode deploys production
// (v* tags). The databases were made with `cf d1 create`; forks make their own and put their
// IDs here and in package.json's `migrations` scripts (`cf d1 migrations apply`, remote by default).
import { bindings, defineConfig, triggers } from 'cf/config';

const DATABASES = {
  production: { name: 'lelap-sync', id: '0561593f-a7b9-4aa8-9e99-8a125f9b0503' },
  staging: { name: 'lelap-sync-staging', id: 'b0d41aa9-d43d-446b-9022-874ba2e9527d' },
};

export default defineConfig(({ mode }) => {
  const staging = mode === 'staging';
  const domain = staging ? process.env.SYNC_STAGING_DOMAIN : process.env.SYNC_DOMAIN;
  // Daily upkeep drops old pairings, and groups idle for SYNC_IDLE_EXPIRY_DAYS. Unset means
  // groups never expire (M52); lelap.app sets 730 in production.
  const expiry = process.env.SYNC_IDLE_EXPIRY_DAYS;
  return {
    worker: {
      name: staging ? 'lelap-sync-staging' : 'lelap-sync',
      compatibilityDate: '2026-11-01',
      entrypoint: './src/index.ts',
      workersDev: !domain,
      previewUrls: !domain,
      ...(domain ? { domains: [domain] } : {}),
      triggers: [triggers.scheduled({ schedule: '17 3 * * *' })],
      env: {
        DB: bindings.d1(DATABASES[staging ? 'staging' : 'production']),
        ...(expiry ? { SYNC_IDLE_EXPIRY_DAYS: bindings.text(expiry) } : {}),
      },
    },
  };
});
