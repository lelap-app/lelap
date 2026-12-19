# Submitting Lelap to F-Droid

Step by step, for the maintainer: from a stable tag to Lelap listed on F-Droid with our signature
(M28). How the reproducible build works is in [M28](../milestones/m28.md); the recipe is
[`app.lelap.yml`](app.lelap.yml) next to this file.

Examples use `1.0.0`. For another version, `node scripts/release.mts apk vX.Y.Z arm64-v8a fdroid`
(and `armeabi-v7a`) prints the APK names and versionCodes.

## 1. Before you start

Every item must hold, or the merge request stalls.

- [ ] Lelap has been **developed in public for six months**, so from 2027-05-16 (the repository is
      from 2026-11-16), or has “been proven to have some users”: F-Droid's
      [inclusion policy](https://f-droid.org/docs/Inclusion_Policy/), read 2026-12-19. Any stable
      version will do; it doesn't have to be 1.0.0.
- [ ] A **stable tag** (`v1.0.0`, not a beta) is released. F-Droid's update check only follows tags
      matching `^v[0-9]+\.[0-9]+\.[0-9]+$`.
- [ ] Its GitHub release has both F-Droid APKs, `SHA256SUMS` and the attestations:
      `gh release view v1.0.0` lists `lelap-1.0.0-fdroid.apk` and `lelap-1.0.0-fdroid-armv7.apk`.
- [ ] The F-Droid APKs **reproduce on Linux**:
      `gh workflow run verify-fdroid.yml -f tag=v1.0.0`, then
      `gh run watch` until both jobs (`Reproduce (arm64-v8a)`, `Reproduce (armeabi-v7a)`) are green.
      F-Droid only publishes our signed APK when its own build is byte for byte the same; a red
      job here means a red build there.
- [ ] The tag's `apps/app/app.json` holds the stamped `"versionCode"` (the release pull request
      commits it; the release workflow refuses a stable tag without it).
- [ ] Release notes exist for both codes:
      `fastlane/metadata/android/en-US/changelogs/10000991.txt` and `10000992.txt` (500 characters
      at most each).
- [ ] The listing reads right: `fastlane/metadata/android/en-US/` holds `title.txt`,
      `short_description.txt` (80 characters at most), `full_description.txt` (4000 at most),
      `images/icon.png`, `images/featureGraphic.png` and `images/phoneScreenshots/`. F-Droid reads
      these from our repository at the tag; nothing of the listing goes into the recipe.

## 2. Update the recipe in this repository

In `docs/fdroid/app.lelap.yml`, with the version you submit:

| Field                   | Value for 1.0.0                                  |
| ----------------------- | ------------------------------------------------ |
| `Builds[0].versionName` | `1.0.0`                                          |
| `Builds[0].versionCode` | `10000991` (armeabi-v7a)                         |
| `Builds[0].commit`      | the tag's full commit hash (below), not `v1.0.0` |
| `Builds[1].versionName` | `1.0.0`                                          |
| `Builds[1].versionCode` | `10000992` (arm64-v8a)                           |
| `Builds[1].commit`      | the same hash                                    |
| `CurrentVersion`        | `1.0.0`                                          |
| `CurrentVersionCode`    | `10000992` (the arm64 code, the higher one)      |
| `AllowedAPKSigningKeys` | already filled; check it as below                |
| Everything else         | unchanged                                        |

F-Droid's checklist wants the full hash in `commit:`, never a tag or branch. The hash of the
commit the tag points at:

```bash
git fetch --tags origin && git rev-list -n 1 v1.0.0
```

Keep only the version you submit in `Builds:` (two entries, one per CPU type); F-Droid asks that
older versions are removed before the merge.

Check the signing key against the released APK (`apksigner` is in the Android SDK's
`build-tools/<version>/`):

```bash
gh release download v1.0.0 -p 'lelap-1.0.0-fdroid.apk' -D /tmp/fdroid-check
apksigner verify --print-certs /tmp/fdroid-check/lelap-1.0.0-fdroid.apk | grep SHA-256
```

The SHA-256 digest must equal `AllowedAPKSigningKeys` (lower case, no colons). Commit the recipe
change through a normal pull request, so the repository keeps the submitted version.

## 3. A GitLab account and a fork

fdroiddata lives on GitLab, not GitHub.

1. Sign in to [gitlab.com](https://gitlab.com) (or create an account). A project account rather
   than a personal one is fine; reviewers talk to whoever opens the merge request.
2. Add an SSH key under **Preferences → SSH Keys**, or use HTTPS with a personal access token.
3. Open [gitlab.com/fdroid/fdroiddata](https://gitlab.com/fdroid/fdroiddata) and press **Fork**.
   Namespace: your account. Project name: leave `fdroiddata`. Visibility: public.
4. Clone your fork, shallow, as the full history is large:

   ```bash
   git clone --depth 1 git@gitlab.com:<your-gitlab-user>/fdroiddata.git
   cd fdroiddata
   git checkout -b app.lelap
   ```

## 4. Add the recipe

```bash
cp <path-to-your-lelap-checkout>/docs/fdroid/app.lelap.yml metadata/app.lelap.yml
```

The file name must be the package name, `app.lelap`, plus `.yml`. Keep the comments: they explain
the two builds to reviewers.

Optional, but it saves a review round: let F-Droid's own tools check it. With Docker, from the
`fdroiddata` folder:

```bash
docker run --rm -u $(id -u):$(id -g) -v "$PWD":/repo registry.gitlab.com/fdroid/docker-executable-fdroidserver:master lint app.lelap -v
docker run --rm -u $(id -u):$(id -g) -v "$PWD":/repo registry.gitlab.com/fdroid/docker-executable-fdroidserver:master rewritemeta app.lelap -v
```

`lint` must report no warnings. `rewritemeta` reformats the file into F-Droid's canonical order; if it
changes the file (`git diff`), keep its version. A full `fdroid build` needs the Android SDK and
NDK and takes long; the merge request's pipeline runs it anyway.

## 5. Commit and push

```bash
git add metadata/app.lelap.yml
git commit -m "New app: Lelap"
git push -u origin app.lelap
```

## 6. Open the merge request

GitLab prints a link after the push; or on your fork: **Merge requests → New merge request**.

| Field                                    | Value                                                     |
| ---------------------------------------- | --------------------------------------------------------- |
| Source branch                            | `<your-gitlab-user>/fdroiddata` : `app.lelap`             |
| Target branch                            | `fdroid/fdroiddata` : `master`                            |
| Title                                    | `New app: Lelap`                                          |
| Description                              | the default template fills in by itself; fill it as below |
| Labels, milestone                        | leave empty; the template's `/label` line sets _New App_  |
| Allow commits from members who can merge | on (reviewers may fix small things themselves)            |

The template has two questions at the top and a checklist below.

**"Introduce the functions and usage of your app in summary, and attach some screenshots":**

> Lelap is an open-source (AGPL-3.0) audiobook and podcast player: LibriVox, Open Library, podcast
> feeds and your own files, played, downloaded and remembered. Add-ons (small HTTP services that
> return JSON) bring catalogs and metadata. The F-Droid flavour has no self-updater and no
> over-the-air updates.

Drag the four files from `fastlane/metadata/android/en-US/images/phoneScreenshots/` into the
description box; GitLab uploads them.

**"Why you wrote this app, and what it does that similar apps in F-Droid don't":** in your own
words. The points Lelap's own docs make: one player for audiobooks and podcasts together, open
add-ons for catalogs instead of a fixed list of services, and end-to-end encrypted sync with a
self-hostable server.

**Checklist.** Tick what holds; for Lelap:

| Item                                                           | Lelap                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Complies with the inclusion policy                             | yes, from 2027-05-16 (step 1): free licence, no Google Play services or Firebase, casting over open protocols |
| Author notified                                                | yes, you are the author                                                                                       |
| Fastlane metadata upstream                                     | yes, `fastlane/metadata/android/en-US` with summary, description, images, changelogs                          |
| Docs items (guide, templates, metadata reference, quick start) | tick once you've read them; they're links in the template                                                     |
| Title `New app: Lelap`                                         | yes                                                                                                           |
| Fork public, branch not protected                              | check under the fork's **Settings → Repository → Protected branches**                                         |
| Related fdroiddata and RFP issues referenced                   | search [rfp](https://gitlab.com/fdroid/rfp/issues) for "Lelap"; none: delete the `Closes rfp#` line           |
| One app per merge request                                      | yes                                                                                                           |
| `metadata/app.lelap.yml`, valid YAML, LF line endings          | yes                                                                                                           |
| No summary, description or images in the merge request         | yes: the **Changes** tab shows only `metadata/app.lelap.yml`                                                  |
| Releases tagged, auto update on                                | yes: `AutoUpdateMode: Version`, `UpdateCheckMode: Tags`                                                       |
| Issue tracker and contact                                      | yes: `IssueTracker` in the recipe                                                                             |
| AuthorName                                                     | yes: `Lelap`                                                                                                  |
| External repos as submodules                                   | not applicable: none                                                                                          |
| Reproducible builds                                            | yes: `binary:` and `AllowedAPKSigningKeys`                                                                    |
| ABI split                                                      | yes: one entry per CPU type                                                                                   |
| Only the latest version, no disabled versions                  | yes, after step 2                                                                                             |
| `commit` is the full hash                                      | yes, after step 2                                                                                             |
| Pipelines pass, warnings explained                             | tick when green (step 7)                                                                                      |

Under **Reproducible builds** it helps to add one line: "The recipe builds unsigned APKs and
publishes our signed ones from the GitHub release when they match; we check this on every tag
with a Linux workflow (`.github/workflows/verify-fdroid.yml`)."

F-Droid's runners are free. If GitLab asks for a phone number or a card to run the pipeline,
don't give one: leave a note in the merge request and the maintainers start it.

## 7. The pipeline and the review

The merge request runs F-Droid's pipeline: lint, schema check, then a full build of both entries
in a clean Debian container. Watch it under the merge request's **Pipelines** tab.

- **Build fails on a difference:** the reproduction did not match. Download the job log; it names
  the differing files. Compare with our own `verify-fdroid.yml` run for the same tag, fix the
  build in this repository, release a new patch tag and update the recipe's versions.
- **Scanner complaints** (binaries, non-free libraries in `node_modules`): `scanignore:
node_modules` already covers the npm tree, as Metro and Hermes build the JavaScript from source
  during the build. Expect a question about this anyway; that sentence is the answer.
- **Anti-features:** reviewers decide whether a listing gets labels such as _NonFreeNet_ (the app
  talks to services that aren't free software). Lelap's first-party add-ons use public metadata
  APIs besides open sources; answer which services the app contacts and let them decide.
- Reply in the merge request's threads; push fixes to the same branch and the pipeline reruns.

## 8. After the merge

- F-Droid's build server builds Lelap in its next cycle; the app appears on f-droid.org within a
  few days, under `https://f-droid.org/packages/app.lelap/`.
- Later releases need nothing from you: `AutoUpdateMode` and `UpdateCheckMode` pick up each new
  stable tag, read the versionCode from `app.json` and add both build entries. Each release still
  needs its two changelog files and a green `verify-fdroid.yml` run.
- Tick the M28 Later item and its open checks, set M28 to `done` and run `pnpm roadmap`, and make
  the landing page's F-Droid card link to the listing.
- Install the direct APK, then the F-Droid one over it (and back): both carry our signature, so
  neither should ask to uninstall. That's M28's last open check.
