// The status page Worker for Cloudflare's `cf` CLI (M142). A cron asks every target every 5
// minutes; results live in a SQLite Durable Object, so there is no database to create first.
// Hosts come from the environment when deploying, so forks deploy to their own and check only
// what they run.
import { bindings, defineConfig, exports, triggers } from 'cf/config';

const name = 'lelap-status';
const domain = process.env.STATUS_DOMAIN;

// One target per line: a name, `|`, an address. `{NAME}` is replaced by the variable NAME; a line
// whose variable is unset is left out. Sync's production `/` never touches its database.
const TARGETS = `Landing page | https://{LELAP_DOMAIN}/
Web app | {WEB_ORIGIN}/
Catalog | https://{CATALOG_DOMAIN}/health
LibriVox add-on | https://{CATALOG_DOMAIN}/librivox/manifest.json
Proxy | https://{PROXY_DOMAIN}/health
Sync | https://{SYNC_DOMAIN}/
Sync staging | https://{SYNC_STAGING_DOMAIN}/health
Updates | https://{UPDATES_DOMAIN}/health
`;

const HOSTS = [
  'STATUS_DOMAIN',
  'LELAP_DOMAIN',
  'WEB_ORIGIN',
  'CATALOG_DOMAIN',
  'PROXY_DOMAIN',
  'SYNC_DOMAIN',
  'SYNC_STAGING_DOMAIN',
  'UPDATES_DOMAIN',
] as const;
const hosts = Object.fromEntries(
  HOSTS.flatMap((key) => (process.env[key] ? [[key, bindings.text(process.env[key])]] : [])),
);

// Email on state changes is optional: STATUS_EMAIL_FROM adds the EMAIL binding, and the address
// it goes to is the STATUS_EMAIL_TO secret.
const from = process.env.STATUS_EMAIL_FROM;
const email = from ? { STATUS_EMAIL_FROM: bindings.text(from), EMAIL: bindings.sendEmail() } : {};

export default defineConfig({
  worker: {
    name,
    compatibilityDate: '2026-11-01',
    entrypoint: './src/index.ts',
    workersDev: !domain,
    previewUrls: !domain,
    ...(domain ? { domains: [domain] } : {}),
    triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
    env: {
      TARGETS: bindings.text(TARGETS),
      ...hosts,
      ...email,
      STORE: bindings.durableObject({ worker: name, exportName: 'StatusStore' }),
    },
    exports: {
      StatusStore: exports.durableObject({ storage: 'sqlite' }),
    },
  },
});
