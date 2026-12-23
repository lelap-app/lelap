// The proxy Worker for Cloudflare's `cf` CLI: RSS feeds and cover images for the web app, which
// browsers can't read across origins. It never passes audio. The custom domain (PROXY_DOMAIN) and
// the web app's origin (WEB_ORIGIN) come from the environment when deploying, so forks deploy to
// their own. Add a rate limiting rule for the domain in the dashboard (the free plan has one).
import { bindings, defineConfig } from 'cf/config';

const domain = process.env.PROXY_DOMAIN;

export default defineConfig({
  worker: {
    name: 'lelap-proxy',
    compatibilityDate: '2026-11-01',
    entrypoint: './src/index.ts',
    workersDev: !domain,
    previewUrls: !domain,
    ...(domain ? { domains: [domain] } : {}),
    env: {
      // The web app's origin, such as https://listen.example.org; `*` allows any.
      ALLOW_ORIGIN: bindings.text(process.env.WEB_ORIGIN || '*'),
    },
  },
});
