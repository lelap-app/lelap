# @lelap/docker-server

The Node entries that run Lelap's services in Docker, for self-hosting: the same Hono apps as on
Cloudflare Workers, with Node's built-in SQLite instead of D1, a folder instead of R2 and files
instead of Durable Objects. How to run, configure and back up a server is in
[`docker/README.md`](../README.md); this README is for working on the entries.

| File                                  | What                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `src/catalog.ts`                      | The catalog service, its secrets from the environment or made once              |
| `src/proxy.ts`, `src/guardedFetch.ts` | The proxy, with a `fetch` that refuses private addresses                        |
| `src/memoryCache.ts`                  | The Cache API's job in memory: responses kept for their `max-age`               |
| `src/sync.ts`, `src/sqliteStore.ts`   | The sync service on a SQLite file, with the D1 migrations (`syncMigrations.ts`) |
| `src/updates.ts`                      | Over-the-air manifests and bundles from a folder                                |
| `src/admin.ts`, `src/syncAdmin.ts`    | The admin page each service has in Docker: checks, settings and counts          |
| `src/backup.ts`, `src/syncDb.ts`      | Backing up, verifying and restoring the sync database (`sync-db.mjs`)           |
| `src/grantFiles.ts`                   | Hardcover sign-ins, one file per grant                                          |
| `src/secrets.ts`, `src/serve.ts`      | Secret settings, and serving an app over Node's HTTP server                     |
| `build.mjs`                           | Bundles each entry into `dist/` for the Dockerfiles                             |

```sh
pnpm --filter @lelap/docker-server test    # Vitest, next to the source
pnpm --filter @lelap/docker-server check   # tsc
pnpm --filter @lelap/docker-server build   # dist/, what the images copy
```
