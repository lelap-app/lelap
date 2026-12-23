# services

Small Hono services that run on Cloudflare Workers and, for self-hosters, in Docker. See
[`docs/architecture.md`](../docs/architecture.md) and [`docs/brief.md`](../docs/brief.md). Self-hosting, with the admin page each service has in
Docker (never on Workers), backups and reverse proxies: [`docker/README.md`](../docker/README.md).

Each service has a README of its own: what it serves, its routes, how to run and test it, and
how it deploys.

| Service                          | What                                                        |
| -------------------------------- | ----------------------------------------------------------- |
| [`catalog`](catalog/README.md)   | The first-party add-ons, on one Worker                      |
| [`proxy`](proxy/README.md)       | Feeds and covers for the web app; never audio               |
| [`sync`](sync/README.md)         | Encrypted sync: sealed messages per group and pairing blobs |
| [`updates`](updates/README.md)   | Over-the-air update manifests for expo-updates              |
| [`status`](status/README.md)     | The status page: checks every service every 5 minutes       |
| [`template`](template/README.md) | The smallest add-on, to copy                                |

## `template`

The smallest third-party add-on: one catalog, meta and streams for two LibriVox recordings, with a
README on copying it, running `cf dev`, adding it in Lelap and deploying. CI type-checks,
tests and bundles it.

## Deploying to Cloudflare

Each Worker deploys with Cloudflare's [`cf` CLI](https://developers.cloudflare.com/cf/) from its
`cloudflare.config.ts`. The configs hold no account and no host: the account comes from
`cf auth login` (or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`), and the hosts from
environment variables read while building, so a fork deploys to its own without editing source.
`cf` sends usage data unless `CF_SEND_TELEMETRY=false`.

1. Install and sign in, from the repository root:

   ```sh
   corepack enable && pnpm install
   export CF_SEND_TELEMETRY=false
   pnpm --filter @lelap/proxy exec cf auth login
   ```

   The login asks for a long list of permissions; the ones for API tokens can stay off.

2. Create what the services keep their data in. Durable Objects (catalog, status) need nothing:
   the first deploy creates them.

   ```sh
   cd services/sync
   pnpm exec cf d1 create --name lelap-sync           # prints the database id
   pnpm exec cf d1 create --name lelap-sync-staging   # only if you want a staging server
   pnpm exec cf r2 buckets create --name lelap-downloads   # for updates
   ```

   Put the database ids in `services/sync/cloudflare.config.ts` and in the `migrations` scripts of
   `services/sync/package.json`. A bucket with another name goes in
   `services/updates/cloudflare.config.ts`.

3. Deploy, with your domains in the variables below (`run` matters: `pnpm deploy` is pnpm's own
   command). A domain variable attaches that custom domain, which must be a zone in the same
   account, and the Worker answers there only; without one it answers on
   `<name>.<your-subdomain>.workers.dev`.

   ```sh
   CATALOG_DOMAIN=catalog.example.org pnpm --filter @lelap/catalog run deploy
   PROXY_DOMAIN=proxy.example.org WEB_ORIGIN=https://listen.example.org pnpm --filter @lelap/proxy run deploy
   UPDATES_DOMAIN=updates.example.org pnpm --filter @lelap/updates run deploy
   pnpm --filter @lelap/sync run migrations    # cf applies them to the remote database
   SYNC_DOMAIN=sync.example.org pnpm --filter @lelap/sync run deploy
   ```

   Staging sync is `migrations:staging` and `deploy:staging` (`--mode staging`) with
   `SYNC_STAGING_DOMAIN`.

4. Set the secrets a service uses (catalog and status; see their READMEs). Read each value
   without echoing it, so it stays out of the shell history; later deploys keep it:

   ```sh
   read -rs VALUE && pnpm --filter @lelap/catalog exec cf workers secrets update PODCASTINDEX_KEY \
     --worker lelap-catalog --type secret_text --text "$VALUE"
   ```

5. Check each one from outside, the way the deploy jobs do: `pnpm smoke catalog
https://catalog.example.org` (also `proxy`, `sync`, `updates`, `status`).

| Service   | Variables read while building                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog` | `CATALOG_DOMAIN`; `APP_ORIGINS`, web builds of the app the configure pages may send listeners back to                                                                                             |
| `proxy`   | `PROXY_DOMAIN`; `WEB_ORIGIN`, the one origin allowed to read it (`*` when unset)                                                                                                                  |
| `sync`    | `SYNC_DOMAIN`, or `SYNC_STAGING_DOMAIN` with `--mode staging`; `SYNC_IDLE_EXPIRY_DAYS` (unset: groups never expire)                                                                               |
| `updates` | `UPDATES_DOMAIN`                                                                                                                                                                                  |
| `status`  | `STATUS_DOMAIN`; each host it checks (`LELAP_DOMAIN`, `WEB_ORIGIN`, `CATALOG_DOMAIN`, `PROXY_DOMAIN`, `SYNC_DOMAIN`, `SYNC_STAGING_DOMAIN`, `UPDATES_DOMAIN`); `STATUS_EMAIL_FROM` turns on email |

To see what a deploy would upload, with its bindings, without changing anything:
`pnpm exec cf build && pnpm exec cf deploy --prebuilt --dry-run --no-provision` in the service's
folder. `--no-provision` makes a binding whose resource is missing fail instead of creating a new
one. `cf` has no rollback command: deploy the older commit again, or pick an earlier version under
the Worker's **Deployments** in the Cloudflare dashboard.

`.github/workflows/services.yml` runs the same steps on pushes to `main` in the `web` environment,
with the variables above as environment variables, the `CLOUDFLARE_WORKERS_API_TOKEN` secret and
the `CLOUDFLARE_ACCOUNT_ID` variable; sync production deploys from `release.yml` on `v*` tags.
