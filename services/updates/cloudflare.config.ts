// The updates Worker for Cloudflare's `cf` CLI: over-the-air JavaScript updates for the Android
// app (the Expo Updates protocol). It reads the manifests and bundles that the release workflow
// signs and uploads to the downloads bucket; it holds no secret. Never audio. The custom domain
// comes from UPDATES_DOMAIN when deploying, so forks deploy to their own.
import { bindings, defineConfig } from 'cf/config';

const domain = process.env.UPDATES_DOMAIN;

export default defineConfig({
  worker: {
    name: 'lelap-updates',
    compatibilityDate: '2026-11-01',
    entrypoint: './src/index.ts',
    workersDev: !domain,
    previewUrls: !domain,
    ...(domain ? { domains: [domain] } : {}),
    env: {
      BUCKET: bindings.r2({ name: 'lelap-downloads' }),
    },
  },
});
