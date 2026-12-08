# @lelap/updates

Over-the-air JavaScript updates for the Android app (Worker `lelap-updates`, M18). It answers the
[Expo Updates protocol](https://docs.expo.dev/technical-specs/expo-updates-1/) version 1 from the
downloads bucket: `GET /manifest` with the `expo-runtime-version` and `expo-channel-name`
(`production` or `beta`) headers returns the signed manifest the release workflow uploaded, or
`204` when there is nothing newer. Signing happens in CI, so the Worker holds no secret. Bundles are
served from the downloads host; `GET /ota/…` serves them too, for self-hosting without a bucket.
Never audio.

```sh
pnpm --filter @lelap/updates dev    # wrangler dev, with a local R2 bucket
pnpm --filter @lelap/updates test
```

Deploys from `services.yml` (job `deploy-updates`); set `UPDATES_DOMAIN` (`updates.lelap.app`) in
the `web` environment. Setup: [M18](../../docs/milestones/m18.md#setup).
