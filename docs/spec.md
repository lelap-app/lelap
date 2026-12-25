# Lelap specification

What Lelap must do. Why it is this way is in the [brief](brief.md); how the pieces fit together is
in [`architecture.md`](architecture.md); the look is in [`design.md`](design.md); what gets built
when is in [`roadmap.md`](roadmap.md) and the [milestones](milestones/). The feature list below is
also the README's: change both together.

## The product

**From first chapter to fast asleep.** Lelap is an open-source player for audiobooks and podcasts.
The app plays, downloads, remembers your place and syncs it; add-ons bring the catalogs, metadata
and audio sources. It runs on Android and on the web from one codebase, and every server piece can
be self-hosted with Docker.

- **Android first,** the same code on the web; no iOS app (iPhone users get the web app).
- **Add-ons** are stateless HTTP services returning JSON, modelled on Stremio's add-on protocol.
  Anyone can host one and share its manifest URL; the app stores only add-on URLs.
- **A self-hostable backend:** the catalog, proxy, sync, updates and status services run on
  Cloudflare Workers and, unchanged, in Docker.

## What it does

- Plays audiobooks and podcasts (m4b, m4a, mp4, mp3, aac, ogg, opus, flac and wav) in the
  background, with the screen off. On Android a call pauses it or lowers the volume to a level you
  choose.
- Downloads for offline listening, and works fully in airplane mode. Finished books' downloads can be
  removed together, never by themselves.
- Remembers speed per book, rewinds smartly after pauses, and fades out with the sleep timer; after
  the timer the player offers to go back to when you last used it. On Android a bedtime routine can
  turn the volume down, on a cast speaker too.
- Keeps a short history of each book's plays, pauses, skips and jumps on the device. After a long
  jump, one tap goes back; on Android the notification and Android Auto offer it too.
- Boosts voices, skips silence (showing the time saved) and keeps loudness even, per book or per
  podcast. In the browser, skip silence works on constant-bitrate MP3 files such as LibriVox's, on
  variable-bitrate MP3 in Chrome and Firefox, and on M4B, Opus, Ogg and FLAC files.
- Opens the library in groups: in progress, not started, finished and did not finish.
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

## What it never does

- Audio only ever comes from open sources (LibriVox, Open Library, Podcast Index, RSS) and
  storage the user controls (local files, WebDAV, Audiobookshelf and the other servers above).
  Official public metadata APIs give metadata only, never audio, with credit to the source
  wherever its data shows.
- Audio never touches Lelap's servers: services may proxy feeds, covers, chapters files and
  transcripts for the web app, never audio.
- No list, store or recommendations of third-party add-ons.
- No account: library, progress, downloads and playlists live on the device, and sync is
  end-to-end encrypted.
