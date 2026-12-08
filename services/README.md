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
README on copying it, running `wrangler dev`, adding it in Lelap and deploying. CI type-checks,
tests and bundles it.
