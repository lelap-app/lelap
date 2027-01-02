# Architecture

How Lelap fits together, on one page. Why things are this way is in [`brief.md`](brief.md); what
each milestone added is in [`milestones/`](milestones/). What Lelap must do is in [`spec.md`](spec.md).

## The big picture

Kept apart on purpose: the device, which does the work and holds the data;
services anyone can run, which only answer questions; and the sources audio comes from, reached
directly.

<img src="images/architecture-overview.svg" alt="The device does the work and keeps the data; add-ons and Lelap services answer questions; audio comes straight from open sources or your own storage, never through Lelap's services." width="100%">

- **The app does the work.** It plays, downloads, keeps the library and runs the logic on the
  device. Nothing needs an account.
- **Add-ons bring content.** Stateless HTTP services returning JSON ([protocol](../apps/site/src/pages/docs/protocol.astro),
  [SDK](../packages/sdk)); in-app add-ons run the same routes in a sandbox
  ([M38](milestones/m38.md)). The app stores only their URLs.
- **The user's own storage is built in, not an add-on:** local folders, WebDAV, SMB, SFTP, S3,
  Jellyfin, Audiobookshelf.
  Logins stay sealed on the phone (see the decision in the brief).
- **Audio never touches our servers.** Services proxy feeds, covers, chapters and transcripts for
  the web app, which browsers can't fetch across origins; never audio.

## Where code lives

| Folder              | What                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `apps/app`          | Expo app for Android and web: `app/` screens (Expo Router), `src/` hooks and platform glue           |
| `apps/site`         | Landing page and developer docs (Astro, static)                                                      |
| `packages/core`     | Domain model, Drizzle schema and migrations, library, add-on client, sync, stats, seek               |
| `packages/sdk`      | Add-on protocol as zod schemas, `createAddon()`; MIT, on npm                                         |
| `modules/audio`     | Media3 playback service: queue of parts, speed, focus, sleep timer, sound effects                    |
| `modules/library`   | Folder access, tags and chapters for local files                                                     |
| `modules/download`  | WorkManager downloads with Wi-Fi and charging rules                                                  |
| `modules/cast`      | UPnP, an own Cast v2 client, FCast, and a LAN file server                                            |
| `modules/updater`   | In-app APK updates through PackageInstaller                                                          |
| `modules/widget`    | Home screen widget and Quick Settings tile                                                           |
| `modules/bluetooth` | Connected audio devices, their battery, car detection                                                |
| `modules/netfs`     | SMB and SFTP servers, the local network permission, the add-on sandbox's fetch                       |
| `modules/text`      | Translated lines for native Android text, kept for when the app is closed                            |
| `modules/headless`  | Add-on sandboxes and server tasks without a screen                                                   |
| `modules/fold`      | A foldable's hinge                                                                                   |
| `modules/bars`      | The navigation buttons' colour, for the theme on the screen                                          |
| `modules/boxes`     | Text boxes that tell TalkBack of their words only when they change                                   |
| `services/*`        | Hono services: `catalog` (the first-party add-ons), `proxy`, `sync`, `updates`, `status`, `template` |
| `docker/`           | Node entries, Dockerfiles and compose for self-hosting                                               |
| `examples/`         | Add-on samples in Node, Python and in-app JavaScript; tested in CI                                   |
| `scripts/`          | Release and over-the-air steps, smoke checks, the roadmap table, test servers, emulator runs         |

### Layers inside the app

Each layer only talks to the one below it, so the same screens and logic run on Android and in the
browser, and native code stays behind small APIs.

<img src="images/architecture-layers.svg" alt="Layers inside the app: screens, app glue, core with the SDK beside it, platform adapters, then Android's Kotlin modules and the web's browser APIs." width="100%">

Platform differences live in sibling files: `foo.ts` for Android, `foo.web.ts` for the web.
Native modules have a JavaScript API in `modules/<name>/src`; the app reaches them through
`apps/app/src/platform/`.

## Stack

| Area           | Choice                                                          |
| -------------- | --------------------------------------------------------------- |
| Monorepo       | pnpm workspaces; Changesets for the SDK; Turborepo if needed    |
| App            | Expo with dev client, Expo Router, react-native-web             |
| Styling        | NativeWind (Tailwind classes on native and web)                 |
| Server state   | TanStack Query                                                  |
| Audio, Android | Media3 ExoPlayer in a `MediaLibraryService`, own audio focus    |
| Audio, web     | `<audio>`, volume fade for the sleep timer, Media Session       |
| Database       | SQLite via Drizzle ORM (expo-sqlite; sql.js + OPFS on the web)  |
| Validation     | zod; the protocol's JSON Schema generated with `z.toJSONSchema` |
| Sync crypto    | `@noble` XChaCha20-Poly1305, key shared by a pairing code       |
| Backend        | Hono on Cloudflare Workers (deployed with `cf`); same in Docker |
| OTA updates    | expo-updates, self-hosted server, code-signed bundles           |
| Site and docs  | Astro, static on Cloudflare Pages                               |
| Tests          | Vitest; `@cloudflare/vitest-pool-workers` for services          |

## Inside the app

```
UI (Expo Router, NativeWind)          same screens on Android and web
Core (TypeScript)                     model, add-on client, ID graph, downloads, sync
Platform adapters                     audio, storage, downloads, casting (.native.ts / .web.ts)
Kotlin modules                        Media3 MediaLibraryService, downloads, casting, updater
Storage                               SQLite (Android), SQLite WASM on OPFS (web)
```

The repository layout is in [`AGENTS.md`](../AGENTS.md#repository-map).

**Library reads (M126).** SQLite triggers note each book whose row a list shows changes (the book,
a place, an entry, a download, hiding it, a catalog link) in `book_changes`, one row per book with
a rising `seq`. The Library reads every book once, then only the books noted since
(`libraryBooks` in `packages/core/src/library/bookChanges.ts`). Triggers rather than each writer
saying what it touched, so a scan, sync's apply or a writer added later can't leave a stale row.
They are made in code by `migrateSafely`, dropped for the migrations and made again after:
drizzle-kit rebuilds a table to change it, which would drop them or fail on them.
What the player needs of a book (files, chapters, place, sound) is read for many books at once by
`readPlayFacts` in `packages/core/src/playFacts.ts`; the car's shelves are about 150 books.

### Web

- **Database:** sql.js in memory, saved to OPFS about a second after each change and when the tab
  hides. expo-sqlite's web build needs cross-origin isolation, which blocks covers and audio from
  other sites and does not work in Safari. The file is kept as 256 KB chunk files and a manifest
  (`packages/core/src/chunkedFile.ts`): a save writes only the chunks whose fingerprint (two
  32-bit hashes) differs from the last save's (M106; M80 kept a 49 MB copy to compare with), each
  to a new name, then the manifest, so a save cut short leaves the last one whole. Each chunk is
  written from a copy of its own, since WebKit writes a view's whole buffer. A change in a
  10,000-book library (49 MB) writes 256 KB instead of the whole file. sql.js has no VFS hook, and
  OPFS's in-place writes (`createSyncAccessHandle`) work only in a worker. The database starts
  opening as soon as its file loads, not after the first render (M106).
- **One bundle:** every screen is in the start bundle (`asyncRoutes` off for the web in
  `app.json`, M106). With a screen per chunk, the first screen waited for its chunk and React then
  held it back: with 10,000 books Home took 0.69 s instead of 0.27 s and the Library 0.68 s
  instead of 0.38 s, for 222 KB (56 KB gzipped) less JavaScript at start. What no screen needs to draw
  loads when first used instead (M126): the XML parser for feeds and server listings, and the
  bundled add-ons' code, each a chunk of its own that the service worker caches; zod's
  `fromJSONSchema` is left out by a Metro shim. Android keeps one bundle.
- **Covers from servers** (WebDAV, S3, Subsonic, Plex folder covers) need the server's login, which
  an `<img>` can't send: they are fetched once into OPFS and shown as blob URLs.
- **Audio:** one `<audio>` element and Media Session. The sleep timer fades the element's volume;
  a Web Audio gain node would need CORS on every audio host. Media keys reach it through Media
  Session, whose progress bar is the chapter (the whole book without chapters); the app's own shortcuts (play, skip, chapters, speed, a bookmark, the tabs by number) are listed under ?.
- **Downloads:** fetch into OPFS while the tab is open, when the audio host allows CORS, and wait
  while the browser is offline. A book that doesn't fit the browser's quota isn't started; the
  first download asks the browser to keep its storage (`navigator.storage.persist`). No Wi-Fi or
  charging rules. Local library folders are Android only.
- **Installed app:** the manifest's shortcuts open in the window already open
  (`launch_handler`), and the window title names the book loaded. Settings offers Install where
  the browser has a prompt (Chromium).
- **Feeds** go through `proxy.lelap.app` (XML only, 10 MB, never audio); plain-http covers too (JPEG, PNG, GIF, WebP or AVIF by their first bytes, 10 MB), and
  Podcasting 2.0 chapters files and transcripts (UTF-8 text only, 5 MB).

### Sync

- **Group:** devices that sync share a random 32-byte key. The server knows a random group ID and
  the SHA-256 of an auth token derived from the key (HKDF), never the key.
- **Oplog:** each sync pushes the rows changed since the last push as operations, sealed with
  XChaCha20-Poly1305 (`@noble/ciphers`: pure JavaScript, so the same code runs in Hermes, browsers
  and Workers; libsodium needs WebAssembly, which Hermes lacks). The newest change to a row wins.
  Deletions travel as tombstones. Books are named by what they are (location, or feed URL and
  episode guid), since row IDs differ per device.
- **Pairing:** a 12-character code (60 bits). Its scrypt output gives the server a lookup ID and a
  key that seals the group secret; the server keeps the blob ten minutes and hands it out once.
  The app on Android runs scrypt in native code (Bouncy Castle, in `modules/netfs`), the web in
  JavaScript; both give the same bytes.
- **What syncs:** places, finished, speed and a book's own sound, bookmarks, streamed books, podcast subscriptions and
  episode places, Up Next, playback settings, profiles, hidden books, which library books are
  which add-on works (keyed on the book's location), the source picked for a work, with a later return to the own copy (M68, M56), and a
  listener's own order of a series (M109). Not:
  local files, downloads, download rules, add-on lists, the list that plays now (M112).
- **Snapshots:** once a group's messages older than 30 days reach 1 MB, a device folds them,
  with the previous snapshot, into a sealed snapshot (the newest change per row) and the server
  drops the messages it covers. New devices start from the snapshot. A group's unfinished uploads
  share one size limit, as large as the group's own: a newer upload, a finished snapshot or lack of
  room removes the ones left behind. Messages younger than 30 days stay, so an app from before
  snapshots that syncs monthly keeps working; one further behind is stopped with “Update Lelap”
  rather than missing changes (M52).
- **Idle groups:** the sync service deletes groups no device has synced with for
  `SYNC_IDLE_EXPIRY_DAYS` days, when set (see the [brief](brief.md#decisions)). A pull notes the group as used at most
  once a day, so pulls stay cheap.
- **Unknown operations:** a version that meets operation types it doesn't know skips them and
  keeps them in the snapshots it writes, folded to the newest per row and capped at 20,000.
- **Whose place:** every place in the playback journal names the profile that listened, so a
  switch of profile never moves it to someone else.
- **Journal times:** the playback journal carries when the place last moved, not when it was
  written, so a stale place loaded on one device never outranks a newer one from another.

## Data

- **One SQLite database per device**, schema in `packages/core/src/schema.ts`, migrations generated
  by `drizzle-kit` (never written by hand). Most tables are per profile.
- **Secrets** (server passwords, the sync key) are sealed with a key from the Android Keystore
  (`expo-secure-store`) and left out of backups.
- **Sync** pushes changed rows as operations sealed with XChaCha20-Poly1305; the server stores a
  group's log under a random ID and never sees the key. Details: [Sync](#sync).
- **Downloads** are files in the app's storage, tracked in the database; the queue runs in
  WorkManager so it survives the app closing.

### What leaves the device

- **Sync** gets your library sealed with a key only your devices have; the server stores
  ciphertext.
- **Add-ons** get an ID or a search, never the library.
- **Scrobble add-ons** get listening events, only if you add one.
- **Logins and the sync key** never leave the device.

## Add-on protocol

Stateless HTTP and JSON, modelled on Stremio's add-on protocol. Every response sends
`Access-Control-Allow-Origin: *`.

```
GET  /manifest.json
GET  /catalog/{type}/{id}/{extra}.json
GET  /meta/{type}/{id}.json
GET  /stream/{type}/{id}.json
GET  /series/{type}/{name}/{extra}.json   (revision 11)
POST /scrobble            (only if declared)
GET  /configure           (the add-on's own settings page)
```

- **Types:** `audiobook`, `podcast`, `episode`.
- **Stream objects:** one file with `chapters`, or `parts` (files with durations); `size`, `mime`,
  `bitrate`, `downloadable`, a stable `sourceKey`. A chapter with an empty title is named by the
  app in the listener's language (M99).
- **Live streams (M154):** `live: true` on a stream (revision 14) makes it a station: no place,
  progress, finish, download, seeking or speed, at most a `start` scrobble event, and the current
  song from ICY or HLS ID3 metadata. The flag lives on the book's `addonItem`, so no migration.
  HLS plays through Media3's HLS module on Android; on the web through the browser's own HLS, else
  hls.js's light build, loaded only when a playlist needs it (the one player library, since MSE
  playback of HLS is too much to write ourselves). Schedules and a `station` type wait for add-ons
  that would use them.
- **Resolve redirect:** a stable `/resolve/…` URL that redirects to a fresh link; the player calls
  it again on 403 or 410.
- **IDs:** Open Library work IDs are canonical; meta add-ons return `externalIds`. Podcasts use
  `podcast:guid` and episode GUIDs.
- **Configuration** lives on the add-on's `/configure` page; the app stores only the URL.
- **Scrobble events** carry an `eventId`, the real timestamp and never the source URL. Since
  revision 10 a scrobbler lists the `events` it uses; the listener's own rating (per profile,
  synced) goes out as `rate`, and `resumed` only to an add-on that heard of the book before (M102).
- **Configure pages** of our Hardcover and gPodder add-ons run on the SDK's `configure` since M102,
  so third-party add-ons get the same two-page flow; links sealed before it still open.
  Hardcover's page offers “Sign in with Hardcover” first (`text.signIn`, M92): the catalog service
  sends the listener to Hardcover and back to `/hardcover/oauth/callback`, then to the rows page of
  the new address, which goes back to the app as before. No protocol change.
- **Whole series** (revision 11): every book of a series in reading order, with titles by
  language, positions and release dates (M127). An app before revision 11 refuses a manifest with
  a resource it doesn't know, so a new resource for every app goes into an add-on of its own.
- **Part transcripts** (revision 12): a stream part may carry `transcripts`, shaped like a feed's
  `podcast:transcript` (address, MIME type, language). The transcript screen shows the playing
  part's, as it does an episode's; an older app drops the field and still plays (M136). Open
  lectures serves Yale's from `/lectures/transcript/{course}/{n}.txt`.
- **Choice settings** (revision 11, inside the app): a setting of type `choice` is a list to pick
  from, with its own `options` or those the add-on's `settings` resource lists for the form so far,
  in a sandbox of its own with the hosts the form grants. A resource rather than a sign-in's
  result, because a sign-in reaches only the add-on's declared hosts, never the server, and a
  resource also serves forms without a sign-in. Plex's libraries are picked this way (M118).
- **Library details, notes and Digest** (revision 13, inside the app): a library file may name its
  book's `description`, `language` and `series`, which take the place of the file's own, and a
  `ref` the app stores and hands back in place reports, with each file's length (M135). A
  listing's `digest` login is answered by the app's native code per request, as Digest binds each
  answer to one address: it travels sealed among the library's headers as `X-Lelap-Digest`, a name
  add-ons may not use, which the player, downloads, cast server and tag reader take out and
  answer, and code that can't (a browser, Expo's `fetch`) drops. The add-on answers Digest for its
  own requests, as the sandbox's `fetch` shows `www-authenticate`.
- **Preparing streams, unmeasured parts, a second look and stream identity** (revision 14, M152):
  audio that answers `503` with `Retry-After` (held between 5 s and an hour) is still preparing:
  for a stream marked `availability: preparing`, the item page probes its first byte before Play,
  shows “Preparing…”, probes again when told, for up to 10 minutes,
  and offers Download when ready; the download worker waits inside its run with no limit of its
  own, so WorkManager's Wi-Fi and charging rules still stop it, and posts “ready” when it is in.
  `404` or `410` ends the wait, with the answer's body when it is plain text of at most 200
  characters. Probing before playing works the same on the web; only marked streams are probed,
  since a server that ignores `Range` sends the whole file. Audio the player meets preparing (an
  unmarked stream, a part mid-book) is the player's (M155): Media3's load policy waits as long as
  `Retry-After` says, for up to 10 minutes, and the web player probes the address after the
  element fails; both show “Preparing…” under the player instead of an error. A seek into a part
  of unknown length is settled once the part is open and its length known, and the meta's
  chapters wait in the book's add-on reference until the last part is measured.
  Parts may come without `durationMs`: the app measures each when it opens it, keeps the book's
  total at 0 until every part is known and counts progress by parts meanwhile. `refreshAfter`
  asks the app for one more look, past its cache, while the item page is open; new streams go
  below. A stream's `format`, `language` and `releaseId` (a lowercase URN compared whole) feed
  M153's ordering and merging. An older app ignores the fields, plays a preparing stream as if it
  were ready, and skips a stream with an unmeasured part.
- **The app's revision, a minimum and 426** (revision 15, M156): the app sends
  `Lelap-Protocol: <its revision>` on every resource request (catalog, meta, stream, artwork,
  series, health, scrobble; every call of an add-on inside the app, as `appProtocol`) to an add-on
  whose manifest declares 15 or higher, never on the manifest or on audio, the same on Android
  (voice search included) and the web. Opt-in because on the web a custom header asks for a CORS
  preflight that older add-ons may not answer; no header means revision 14 or older. Every
  app-side cache of add-on answers is kept under the app's revision (the in-memory query and
  source caches, and the kept whole series, which gained a `protocol` column), so an answer an
  older or newer app got is never reused. A manifest's `minProtocolVersion` above the app's
  revision means the app asks the add-on nothing, `/health` included, and its row and catalog rows
  say “Needs a newer Lelap” with Update (the in-app updater on the direct APK, the release page on
  F-Droid and the web); this replaces the quiet “newer revision” note. `426 Upgrade Required` on
  any resource request means the add-on refuses this app: “Update Lelap to use {add-on}” with
  Update, plus a plain-text body of at most 200 characters, and nothing more is asked until the
  app's revision changes (kept on the device, so a restart doesn't ask again); scrobble events
  wait meanwhile. That covers apps that predate `minProtocolVersion`, which the SDK's
  `createAddon({ minProtocolVersion })` answers with `426` by itself. The SDK's preflight adds
  `Access-Control-Max-Age: 86400`. Asked for by a third-party add-on author.
- **Stream choice in the app** (M153): the item page orders every add-on's streams once, by the
  profile's preferred languages (default: the profile's language), then preferred formats, then
  the add-ons' order; a stream without the field sorts after those that match. Streams with the
  same `releaseId` are one row naming each add-on, playing a ready copy first, then the
  listener's language and format, then the add-ons' order. When the player can't open a copy
  before it played, the app plays the row's next ready copy in the same book (M155); a copy that
  fails after it played keeps its error, since the place is in that copy.
  Only preparing streams can be hidden. Three settings, per profile and synced; no rules editor,
  so add-ons keep no ordering settings of their own for this.

First-party add-ons: Catalog (Open Library, Audnexus, Podcast Index), LibriVox, Whole series
(Wikidata), Internet Archive
(old-time radio, lectures and readings that are public domain or Creative Commons; added by its
manifest URL, not by default), Open lectures (complete Open Yale Courses from a hand-kept list,
offered under Lelap's own add-ons, M132), Lepak (Malay, Indonesian and Singapore podcasts from
Podcast Index by language, offered the same way, M131), the Hardcover and gPodder scrobblers, and inside the app the Open
Library reading log scrobbler, whose archive.org keys stay sealed on the phone. RSS, local files
and the user's own storage (WebDAV, SMB, SFTP, S3, Jellyfin, Audiobookshelf) are built into the
app; see the [brief](brief.md#decisions).

## Hosts

| Host                | What                                                    | Runs on                              |
| ------------------- | ------------------------------------------------------- | ------------------------------------ |
| `lelap.app`         | Landing page, `/docs`, terms, privacy                   | Cloudflare Pages                     |
| `listen.lelap.app`  | The web app (PWA)                                       | Cloudflare Pages                     |
| `dl.lelap.app`      | APKs, `latest.json`, `beta.json`, over-the-air images   | R2                                   |
| `updates.lelap.app` | Over-the-air manifests, bundles and patches             | Worker + R2                          |
| `catalog.lelap.app` | First-party add-ons; Hardcover sign-ins                 | Worker + Cache API + Durable Objects |
| `proxy.lelap.app`   | Feeds, covers, transcripts for the web app; never audio | Worker + Cache API                   |
| `sync.lelap.app`    | Encrypted sync logs: blobs and oplogs                   | Worker + D1                          |
| `status.lelap.app`  | Status page: every service, every 5 minutes             | Worker + Cron + Durable Object       |

Every host comes from configuration (`LELAP_DOMAIN`), so a fork or a self-hoster changes no
source. The same services run in Docker (`ghcr.io/lelap-app/*`) with SQLite and disk instead of
D1 and R2.

Self-hosting: images `web`, `catalog`, `proxy`, `sync`, `updates` on `ghcr.io`; storage adapters swap D1 for
SQLite and R2 for disk or MinIO. `docker compose up` runs them all and generates its secrets (M95).
Each service has an admin page on a port of its own in Docker only, behind a token and local
addresses; the Workers have none.

## Pipelines

| Workflow       | When                                      | What                                                                                                     |
| -------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ci.yml`       | Every pull request and push to `main`     | Format, lint, type-check, test, build; Kotlin unit tests when native code changes                        |
| `site.yml`     | Push to `main` touching the site          | Builds and deploys `lelap.app`; variables `LELAP_BETA`, `LELAP_RELEASED` and `LELAP_PLAY` pick its state |
| `web.yml`      | Push to `main` touching the app           | Builds and deploys `listen.lelap.app`                                                                    |
| `services.yml` | Push to `main` touching services          | Deploys the Workers; sync goes to staging                                                                |
| `sdk.yml`      | Push to `main` changing the SDK's version | Publishes `@lelap/sdk` to npm with provenance                                                            |
| `release.yml`  | Tag `v*`                                  | See below                                                                                                |

Every deploy job ends with `scripts/smoke.mts` for what it deployed: read-only
checks of the live address, such as health, the landing and privacy pages, robots.txt and the
web app's script, retried for a minute. A failure turns the run red; nothing rolls back on its
own.

A release tag (`v1.2.3`, or `v1.2.3-beta.4` for a beta):

<img src="images/release-pipeline.svg" alt="A version tag runs the checks and builds unsigned APKs, waits for a maintainer to approve, signs the direct and F-Droid APKs in parallel, then publishes them, the over-the-air bundle and the Docker images." width="100%">

1. **Verify:** stamps the version into `app.json`, runs every check.
2. **Build:** two unsigned APKs in parallel, direct and F-Droid (no self-updates,
   reproducible), both for `arm64-v8a`, and the Google Play bundle. No secrets,
   so this job may read the pnpm and Gradle caches that runs on `main` saved
   (`.github/actions/unsigned-apk`) and nothing else writes. A pull request's or a tag's own
   caches are invisible to other runs.
3. **Approval:** a maintainer approves once, in the `approve` job (`release-approval` environment).
   Every job that uses the `release` environment waits for it; that one holds the signing keys and
   only tags can use it.
4. **Sign:** the direct and the F-Droid APKs in parallel. Each APK's SHA-256 must match what the
   build job reported; `zipalign` checks the alignment, `apksigner` signs
   (`scripts/sign-apks.sh`), and each APK is attested. Signing only adds the signature block, so
   F-Droid's rebuild still matches.
5. **Publish:** APKs to R2 (`beta.apk`, and `latest.apk` for stable) and a
   GitHub release with both APKs, the Play bundle and `SHA256SUMS`; `beta.json` or
   `latest.json` goes last, so it never points at a missing file.
6. **Over the air:** the JavaScript bundle for this native build, signed, for the `beta` (and
   `production`) channel, with bsdiff patches from the newest five updates before it
   ([M70](milestones/m70.md)). Patches can fail without stopping the release.
7. **Images:** five multi-arch images on `ghcr.io`.
8. **Sync to production:** stable tags only.

Jobs that hold secrets use no caches and install no packages for the APKs; only the build job,
which holds none, reads caches ([M54](milestones/m54.md)). The SHA-256 check between build and
signing only proves the file was not swapped on the way: what keeps a poisoned cache out is that
only `main` writes the caches the build reads.

`beta.json` and `latest.json` list the APK under `apks` by CPU type; the top-level `url`,
`sha256`, `size` and `versionCode` are the arm64 APK's, which is all that apps from before M54
read. The updater takes the first of `Build.SUPPORTED_ABIS` the release has an APK for, so a
32-bit phone is offered nothing after 0.1.4.

### Triggers and secrets

| Trigger        | Runs                                                                                        | Secrets                             |
| -------------- | ------------------------------------------------------------------------------------------- | ----------------------------------- |
| Pull request   | Check, test, build; no deploys                                                              | None                                |
| Push to `main` | Deploy site, web app and services; sync to staging                                          | `web` environment                   |
| Tag `v*`       | Sign APK, R2 and GitHub Releases, OTA bundle, Docker images, provenance; sync to production | `release` environment, one approval |

Environments over time (dev, production, previews, staging, beta) are in
[`roadmap.md`](roadmap.md#environments).

Protection: tag ruleset for `v*`, required reviewer on `release`, branch protection on `main`,
2FA, read-only default permissions, actions pinned to SHAs, secret scanning, offline keystore backup.

## How a change reaches people

- **JavaScript only:** merged to `main`, the web app has it within minutes; Android gets it with
  the next tag as an over-the-air update, applied on the next start. A phone already on an
  over-the-air update downloads only a patch when there is one.
- **Native code:** a new APK; the app's updater offers it from `latest.json` or `beta.json`.
- **Add-ons:** deploy on their own schedule; the app refreshes manifests on start.

## Android notes

- Targets Android 17 (`targetSdkVersion` 37 in `app.json`), so sound only plays from the
  playback service or a visible screen; anything else is muted and logged as `AudioHardening`. The
  bedtime alarm only reaches a service that already plays.
- Foreground service types `mediaPlayback` and `dataSync`; `POST_NOTIFICATIONS`,
  `REQUEST_INSTALL_PACKAGES`.
- Ask for a battery optimisation exemption on first download.
- Android 17 enforces `ACCESS_LOCAL_NETWORK` at target 36 too. Casting asks in its sheet; library
  servers at a LAN address (private and link-local IPs, `.local`, bare names) ask before they are
  added, tested, played or downloaded from. A background scan never asks: it skips the server and
  Settings offers “Allow”. The rule is `packages/core/src/remote/localNetwork.ts`, the check
  `LocalNetwork.kt` in `modules/netfs`.
- Sideloaded apps need “Unknown sources” enabled in Android Auto's developer settings.
- Signing certificate uses `CN=Lelap`. Losing the keystore means users must reinstall.
