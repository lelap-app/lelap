# M70 Patches from the bundle inside the APK: design

Status: proposal, nothing built; the owner decides whether to build it. Milestone: [M70, Later](../milestones/m70.md). Read from the code
on 2026-12-23; the parts marked “to check” were not tried.

## Intent

A phone's first over-the-air update after an install, or after a new APK, downloads the whole
bundle (3.2 MB for v0.1.1) even when little changed. Later updates are patches (0.5 MB). The first
one can be a patch too.

**Done when** a fresh install of the previous release takes the next JavaScript-only release as a
patch, for the direct APK and for Google Play.

## What is there already

- **The phone** needs nothing new. `expo-updates` 59 asks for a patch whichever update it runs, and
  sends the ID it runs in `Expo-Current-Update-ID`. When that is the one in the APK, it copies
  `index.android.bundle` out of the APK first and patches the copy (`FileDownloader.kt`,
  `extractEmbeddedPatchBaseAsset`). The result must match the signed manifest's SHA-256, or it takes
  the whole bundle, as today.
- **The updates service** needs nothing new. It looks for `ota/<runtime>/<new>/<base>.patch` by the
  ID the phone sends, and doesn't care where that ID came from.
- **The IDs** are ready since 0.1.3: each build's `app.manifest` has its own, from the commit's time
  and the distribution (`withReproducibleBuild.js`).

What is missing is the bases: `ota-patches.mts` only knows bundles published over the air
(`ota/history.json`). The bundle in an APK is another file: another ID, and for Google Play another
`EXPO_PUBLIC_LELAP_DISTRIBUTION`, so other bytes.

## The change

1. **Keep the bundles.** In the `ota` job, take `assets/index.android.bundle` and the ID in
   `assets/app.manifest` from the signed direct APK, and the same two under `base/` from the Play
   bundle. Upload each as `ota/<runtime>/<embedded id>/<md5>.bundle`, the same shape as an update's
   own files, so the existing checks on names fit. F-Droid's build never asks and is left out.
2. **List them.** A list of their own in `ota/history.json`, next to `updates`:
   `embedded: [{ runtimeVersion, id, publishedAt, files }]`. Not among `updates`: pruning would count
   them as published updates and push real ones out, and no channel record may ever point at one.
   `parseHistory` treats a missing list as empty, and `recordUpdate` and `pickRemovals` must carry
   it along: today they would drop it.
3. **Patch from them.** `pickPatchBases` adds the newest embedded bundles of the same runtime to the
   five updates: two releases, so up to four more patches. The rest of `ota-patches.mts` (build,
   apply, compare, keep only when smaller) stays as it is.
4. **Remove them.** Keep the newest two releases of each runtime that a channel record still uses.
   When the runtime changes, phones need a new APK anyway, and the old bundles go.

A step that fails leaves out a patch and never stops a release, as now.

## Considered and left out

- **Reading the bundle from the APK in the bucket when patching.** It saves storing the bundle
  (about 3 MB compressed for each build), but the Play bundle isn't in the bucket, and the list
  would still have to say which APK has which runtime and ID.
- **Making the APK carry the same bundle as the over-the-air update.** One base would then do for
  both, but the Play build's distribution is inlined in its code, and the update's ID comes from its
  own content.

## Order of work

1. Measure first: patch size and time from the bundle in the 0.1.5 APK to the next
   JavaScript-only bundle. If it isn't well under half the compressed bundle, stop here.
2. `history.ts` with tests: the new list, picking bases, pruning. An old list without `embedded`, and
   a list written by the new code read by the old, must both work.
3. A script that takes the two files out of an APK and a Play bundle, tested with small zip files.
4. The steps in `release.yml`. They run only on a tag.
5. On a phone, at the first JavaScript-only release after one that kept its bundles: install the
   earlier APK, open it, and see `226` for the bundle in the service's log. Again with an install
   from Google Play.

## To check

- That the Play bundle's `index.android.bundle` is byte for byte the one on a phone after Google has
  made its APKs. If not, the patch fails its check and the phone takes the whole bundle: slower than
  today by one wasted request, so Play would be left out.
- How the `ota` job gets the Play bundle: it waits for `apk` today, not for `aab`.
- `services/updates/src/**` deploys the service on a push to `main`, though the service doesn't use
  the part that changes.
