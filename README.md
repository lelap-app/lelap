# Lelap

**From first chapter to fast asleep.**

Lelap is an open-source player for audiobooks and podcasts. The app plays, downloads, remembers
your place and syncs it; add-ons bring the catalogs, metadata and audio sources. It runs on Android
and on the web from one codebase, and every server piece can be self-hosted with Docker.

> **Status:** stable since 0.1.0. The Android app is on Google Play,
> [GitHub Releases](https://github.com/lelap-app/lelap/releases) and the downloads host, and
> updates itself; F-Droid comes later. The web app needs no install. What it must do is in
> [`docs/spec.md`](docs/spec.md), decisions in [`docs/brief.md`](docs/brief.md), architecture in
> [`docs/architecture.md`](docs/architecture.md), progress in [`docs/roadmap.md`](docs/roadmap.md).

## What it does

- Plays audiobooks and podcasts (m4b, m4a, mp4, mp3, aac, ogg, opus, flac and wav) in the
  background, with the screen off. On Android a call pauses it or lowers the volume to a level you
  choose.
- Downloads for offline listening, and works fully in airplane mode. One button removes the downloads
  of finished books that can be fetched again.
- Remembers speed per book, rewinds smartly after pauses, and fades out with the sleep timer, with
  ten more minutes in one press; after the timer the player offers to go back to when you last used
  it. On Android a bedtime routine can turn the volume down, on a cast speaker too.
- Keeps a short history of each book's plays, pauses, skips and jumps on the device. After a long
  jump, one tap goes back; on Android the notification and Android Auto offer it too.
- Boosts voices, skips silence (showing the time saved) and keeps loudness even, per book or per
  podcast. In the browser, skip silence works on constant-bitrate MP3 files such as LibriVox's, on
  variable-bitrate MP3 in Chrome and Firefox, and on M4B, Opus, Ogg and FLAC files.
- Opens the library in groups: in progress, not started, finished and did not finish. Search looks
  through your own books first, also offline, and a mark set by mistake can be undone.
- Shows your listening: time today, this week and this year, streaks, finished books and a year
  in sound to share as an image.
- Organises with tags, playlists, smart lists and one Up next queue, and plays a list from start
  to end. Hides what you don't want in the library, and points out files that look like music.
- Lists a whole series in reading order where Wikidata knows it, with the books you don't have yet
  by their titles, and names the next book at the end of one.
- Rates books in half stars, and marks new podcast episodes.
- Shows a folder of podcast episodes as a podcast, with each episode marked played on its own.
- Plays a podcast's smallest file on mobile data when its feed offers several, and checks a download
  against the hash the feed gives.
- Syncs progress between devices with a pairing code. No account, end-to-end encrypted.
- Plays from your own files and folders; your own WebDAV, S3-compatible, Jellyfin, Emby, Plex,
  Navidrome (or other Subsonic) or Audiobookshelf server; an OPDS catalog such as Calibre's
  content server; SMB and SFTP shares on Android; and
  add-ons: LibriVox, Open Library, Podcast Index, RSS feeds, the Internet Archive, complete Open
  Yale Courses lectures with Yale's transcripts, or add-ons you write yourself. A server can have a
  home and an away address, and the app uses whichever answers.
- Plays live streams an add-on offers, HLS included, with the song or programme on air, and saves
  no place in them.
- Takes covers from the tags or from an image beside the audio, such as `cover.jpg`.
- Shows Hardcover's trending books and your Hardcover lists as catalog rows, once you sign in to
  Hardcover or paste your own token, and keeps your Hardcover shelves and ratings and a gPodder
  server up to date as you listen. Shows your public BookWyrm shelves from your own instance. All
  three are offered in Settings → Library and sources → Add-ons.
- Downloads to an SD card if you like (Android), and lists your own copy first on a book's
  catalog page.
- Finds chapters at the long silences of a book without any (Android), and skips a podcast's
  intro and outro. You can edit any book's chapters.
- Shares a place, a bookmark or the last 30 seconds as a link; whoever opens it plays their own
  copy. Shows a podcast's chapter pictures and soundbites.
- Casts to Sonos, DLNA, Google Cast and FCast speakers without Google's SDK, to one speaker or
  several at once, with your sound settings, and the lock screen, headphones and sleep timer
  controlling them. Speakers you
  played on together come back as one choice. The web app casts through the browser: Google Cast
  in Chrome, AirPlay in Safari.
- Has a car mode with a large cover and big buttons, upright or sideways in a holder, and works in
  Android Auto with the covers on your phone and your lists. Ask the Assistant or Android Auto to
  play a book or an episode by name.
- Comes in five themes (Night, Dusk, Day, Sepia and High contrast) with six accent colours, or
  follows the phone's light or dark setting.
- Works with TalkBack and at the largest text size, and uses the width of tablets, foldables and laptops.
- Profiles for a household, and the app in English and Bahasa Melayu.

## Repository layout

| Path            | What                                                         |
| --------------- | ------------------------------------------------------------ |
| `apps/app`      | The app: Expo for Android and the web                        |
| `apps/site`     | Landing page and add-on docs for lelap.app (Astro, static)   |
| `packages/core` | Domain model, library, add-on client, sync                   |
| `packages/sdk`  | Add-on SDK and protocol types, on npm as `@lelap/sdk`        |
| `services/*`    | Catalog, proxy, sync, update and status services (Hono)      |
| `modules/*`     | Native Android modules: audio, library, downloads, casting … |
| `docker/`       | Images and compose file for self-hosting                     |
| `docs/`         | Spec, brief, architecture, roadmap, one file per milestone   |

## Getting started

You need Node 24 (see `.nvmrc`) and pnpm through Corepack.

```bash
corepack enable
pnpm install
pnpm dev:app
```

`pnpm dev:app` starts the app's dev server; press `w` for the web app. For the Android app on a
phone, see [`apps/app/README.md`](apps/app/README.md).

Useful commands from the root:

| Command         | What it does                              |
| --------------- | ----------------------------------------- |
| `pnpm dev:app`  | Start the app's dev server                |
| `pnpm android`  | Build and run the app on a phone over USB |
| `pnpm dev:site` | Start the landing page on localhost:4321  |
| `pnpm build`    | Build every package                       |
| `pnpm check`    | Type-check every package                  |
| `pnpm test`     | Run every package's tests                 |
| `pnpm lint`     | Lint with ESLint                          |
| `pnpm format`   | Format the repository with Prettier       |

A pre-commit hook runs ESLint and Prettier on staged files. It is installed by `pnpm install`.

## Deployment

GitHub Actions deploys from `main`: the landing page and the web app to Cloudflare Pages, and the
catalog, proxy, updates and status services to Cloudflare Workers (sync to staging). A `v*` tag builds the
signed APKs, publishes them to GitHub Releases and the downloads host with an over-the-air bundle,
an SBOM and the Docker images, and deploys sync to production. Setup is in
[`apps/site/README.md`](apps/site/README.md) and [`services/README.md`](services/README.md);
self-hosting with Docker in [`docker/README.md`](docker/README.md).

## Contributing

Issues and pull requests are welcome. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md); the rules in
[`AGENTS.md`](AGENTS.md) apply to people as much as to coding agents. Report security issues as
described in [`SECURITY.md`](SECURITY.md).

Lelap only ships add-ons for open sources and for storage you control; they may also read
metadata, such as covers and descriptions, from official public APIs, with credit, never audio. We
don't accept code, add-ons, docs or examples aimed at finding or resolving pirated content, and we
don't list third-party add-ons.

## Rights holders

Lelap doesn't host, index or link to audio. To report copyright infringement on our sites, in this
repository or in one of our own add-ons, write to **copyright@lelap.app**.

## License

[GNU AGPL-3.0](LICENSE). If you run a modified Lelap service for others, you share your changes.
The add-on SDK, [`@lelap/sdk`](packages/sdk), is MIT, so anyone can build add-ons with it.
