// The catalog Worker for Cloudflare's `cf` CLI: the Catalog add-on at the root, LibriVox under
// /librivox, Internet Archive under /internet-archive, whole series under /series, Open lectures
// under /lectures, Lepak under /lepak, Hardcover under /hardcover and gPodder sync under /gpodder.
// The custom domain comes from CATALOG_DOMAIN when deploying, so forks deploy to their own; the
// account comes from `cf auth login` or CLOUDFLARE_API_TOKEN and is never committed.
import { bindings, defineConfig, exports } from 'cf/config';

const name = 'lelap-catalog';
const domain = process.env.CATALOG_DOMAIN;

// Optional secrets, set with `cf workers secrets` (README): PODCASTINDEX_KEY and
// PODCASTINDEX_SECRET turn on the Podcast Index catalogs and Lepak; CONFIG_SECRET (32+ random
// characters) lets listeners configure the Hardcover and gPodder add-ons; HARDCOVER_CLIENT_SECRET
// turns on Hardcover sign-in. APP_ORIGINS (web builds of the app, comma-separated) is a var.
export default defineConfig({
  worker: {
    name,
    compatibilityDate: '2026-11-01',
    entrypoint: './src/index.ts',
    workersDev: !domain,
    previewUrls: !domain,
    ...(domain ? { domains: [domain] } : {}),
    env: {
      SOURCE_URL: bindings.text('https://github.com/lelap-app/lelap'),
      // Lelap's app at Hardcover (M92), for signing in instead of pasting a token. Not a secret.
      // Forks register their own under hardcover.app → Account → API Access → Developer Apps: a
      // web app (server-side) with the redirect URL https://<catalog domain>/hardcover/oauth/callback.
      HARDCOVER_CLIENT_ID: bindings.text('c163f021-e15a-4c28-b919-d4a10c45965c'),
      ...(process.env.APP_ORIGINS ? { APP_ORIGINS: bindings.text(process.env.APP_ORIGINS) } : {}),
      // Hardcover sign-ins: one Durable Object per sign-in holds its encrypted tokens.
      HARDCOVER_GRANTS: bindings.durableObject({ worker: name, exportName: 'HardcoverGrants' }),
    },
    exports: {
      HardcoverGrants: exports.durableObject({ storage: 'sqlite' }),
    },
  },
});
