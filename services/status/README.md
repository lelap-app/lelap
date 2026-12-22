# @lelap/status

The status page for Lelap's hosted services (Worker `lelap-status`, [M142](../../docs/milestones/m142.md)).
A Cron Trigger asks every target every 5 minutes with a 10 second timeout: up or down, HTTP
status, time taken and the error. A `/health` that answers `{"status":"down"}` counts as down.
Results live in one SQLite Durable Object, per target and hour, 7 days kept, so there is no
database to create first. Not part of Docker.

| Route              | What                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------- |
| `GET /`            | Each target's state, uptime over 24 hours and 7 days, the last failure, a bar per hour |
| `GET /status.json` | The same as JSON                                                                       |
| `GET /health`      | `{"status":"ok"}`                                                                      |

The routes read only stored results, so the page loads when every service is down. Plain HTML, no
script and no third-party requests; nothing about visitors is stored.

- **Targets** come from `TARGETS` in `cloudflare.config.ts`: one `name | address` per line, with
  `{NAME}` placeholders filled from variables of the same name, which the config takes from the
  environment while building (the `web` environment in CI); a line whose variable is unset is left
  out, so a fork checks only what it runs.
- **Email on changes** is optional: with `STATUS_EMAIL_FROM` set the config adds a `send_email`
  binding, and one message per run with changes goes to the `STATUS_EMAIL_TO` secret.

| File           | What                                    |
| -------------- | --------------------------------------- |
| `src/index.ts` | The Worker, the Cron Trigger, the store |
| `src/check.ts` | Asking the targets                      |
| `src/store.ts` | Results per target and hour, pruning    |
| `src/page.ts`  | The HTML page                           |
| `src/email.ts` | The message sent on a change            |
| `src/app.ts`   | The routes                              |

```sh
pnpm --filter @lelap/status dev    # cf dev on :8790, with /__scheduled to run the checks
pnpm --filter @lelap/status test
```

Deploys from `deploy-status` in `.github/workflows/services.yml`, on its own domain from
`STATUS_DOMAIN`. By hand: [Deploying to Cloudflare](../README.md#deploying-to-cloudflare).
