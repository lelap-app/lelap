# @lelap/updates

Over-the-air JavaScript updates for the Android app (Worker `lelap-updates`, M18). It answers the
[Expo Updates protocol](https://docs.expo.dev/technical-specs/expo-updates-1/) version 1 from the
downloads bucket: `GET /manifest` with the `expo-runtime-version` and `expo-channel-name`
(`production` or `beta`) headers returns the signed manifest the release workflow uploaded, or
`204` when there is nothing newer. Signing happens in CI, so the Worker holds no secret. Images
come from the downloads host; the bundle comes from `GET /ota/…` here. Never audio.

A phone that asks for the bundle with `A-IM: bsdiff` and names the update it runs in
`Expo-Current-Update-ID` gets a patch when the release built one: `226` with `IM: bsdiff` and
`Expo-Base-Update-ID`, from `ota/<runtime>/<id>/<base id without dashes>.patch`. Anything else, a
missing patch or a malformed ID included, gets the whole bundle. The app checks the patched bundle
against the hash in the signed manifest, and asks for the whole bundle when it doesn't match.
`scripts/ota-patches.mts` builds the patches ([M70](../../docs/milestones/m70.md)).

```sh
pnpm --filter @lelap/updates dev    # cf dev, with a local R2 bucket
pnpm --filter @lelap/updates test
```

One test needs `bsdiff` and `bspatch` (`apt install bsdiff`) and is skipped without them;
`ci.yml` installs both.

Deploys from `services.yml` (job `deploy-updates`); set `UPDATES_DOMAIN` (`updates.lelap.app`) in
the `web` environment. Setup: [M18](../../docs/milestones/m18.md#setup). By hand: [Deploying to
Cloudflare](../README.md#deploying-to-cloudflare).
