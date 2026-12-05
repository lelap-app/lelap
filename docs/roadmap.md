# Roadmap

Milestones in the order we plan them. Each has its own file in [`milestones/`](milestones/): its
title, status, summary and pull requests in front matter, what shipped or what is planned, and its
open checks at the end. The table below is generated from those files: change a milestone's file
and run `pnpm roadmap`; never edit the table by hand. `pnpm checks` lists every open check.
Decisions and architecture live in [`brief.md`](brief.md).

<!-- milestones:start -->

| Milestone                                            | Status      | Open checks | In short                                                                                                                                                             |
| ---------------------------------------------------- | ----------- | ----------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [M0 Claim the name](milestones/m0.md)                | Done        |             | Domain, email, GitHub organisation and Cloudflare account                                                                                                            |
| [M1 Audio spike](milestones/m1.md)                   | Done        |           6 | Media3 playback on a real phone: gapless parts, speed, calls, sleep fade                                                                                             |
| [M2 Local library](milestones/m2.md)                 | Done        |          13 | Local files and folders, chapters from tags, progress, bookmarks                                                                                                     |
| [M3 Add-on protocol and SDK](milestones/m3.md)       | Done        |           4 | Add-on protocol, SDK, Workers template, Catalog and LibriVox add-ons                                                                                                 |
| [M4 Downloads](milestones/m4.md)                     | Done        |           8 | Background downloads with Wi-Fi and charging rules, storage overview                                                                                                 |
| [M5 Podcasts](milestones/m5.md)                      | Done        |           5 | RSS, OPML in and out, auto-download, Up Next                                                                                                                         |
| [M6 Web build](milestones/m6.md)                     | Done        |           3 | The same app on the web: OPFS storage, web audio, feed and cover proxy                                                                                               |
| [M7 Sync](milestones/m7.md)                          | Done        |           5 | Pairing code and end-to-end encrypted sync of places and lists                                                                                                       |
| [M8 Release pipeline](milestones/m8.md)              | Done        |           2 | Signed APK in CI, in-app updater, Docker images, landing page live                                                                                                   |
| [M9 Profiles](milestones/m9.md)                      | Done        |           5 | Profiles with avatars, PINs and kids limits                                                                                                                          |
| [M10 Your own storage](milestones/m10.md)            | Done        |           7 | WebDAV (Nextcloud, ownCloud, any server) and S3-compatible buckets                                                                                                   |
| [M11 Background engine](milestones/m11.md)           | Done        |           2 | Up Next with the app closed, feed refresh and auto-download in the background, background sync                                                                       |
| [M12 Look and feel](milestones/m12.md)               | Done        |           4 | UI pass against the design sketch, one icon set, player polish, simple motion                                                                                        |
| [M13 Landing page 2](milestones/m13.md)              | Done        |           2 | Download options (APK, GitHub Releases, Obtainium, F-Droid later), light motion, drop the badge                                                                      |
| [M14 Developer platform](milestones/m14.md)          | Done        |           2 | Developer docs on the site, manifest builder, samples (Hono, Node, Python), hosting guide                                                                            |
| [M15 Find any book](milestones/m15.md)               | Done        |           4 | Search every book (Open Library), item pages without a source, choose between editions and sources                                                                   |
| [M16 Organise](milestones/m16.md)                    | Done        |           6 | Tags, playlists, smart lists, full export and import                                                                                                                 |
| [M17 Car and offline web](milestones/m17.md)         | Done        |          13 | Android Auto browsing, service worker for the web app                                                                                                                |
| [M18 Updates over the air](milestones/m18.md)        | Done        |           7 | OTA bundles with code signing, beta channel for OTA                                                                                                                  |
| [M19 Security and hardening](milestones/m19.md)      | Done        |           9 | Audit of the services and app, key storage in the Android Keystore, CSP for the web app                                                                              |
| [M20 SDK on npm](milestones/m20.md)                  | Done        |           1 | Build step for `@lelap/sdk`, Changesets, publishing with provenance from CI                                                                                          |
| [M21 Translations](milestones/m21.md)                | Done        |           3 | UI text in translation files, a few first languages, a way for others to contribute                                                                                  |
| [M22 Smarter audio](milestones/m22.md)               | Done        |          11 | Volume boost, voice EQ and mono through Media3's audio processors                                                                                                    |
| [M23 Podcasting 2.0](milestones/m23.md)              | Done        |           6 | Transcripts, chapter files, person and season tags, funding links from feeds                                                                                         |
| [M24 Stats and goals](milestones/m24.md)             | Done        |           4 | Listening time, streaks, finished books, an optional yearly goal; computed and kept on device                                                                        |
| [M25 Home screen and tiles](milestones/m25.md)       | Done        |           9 | Android widget, Quick Settings tile, sleep timer from the lock screen                                                                                                |
| [M26 Casting](milestones/m26.md)                     | Done        |          12 | Sonos and DLNA over UPnP, Google Cast speakers (Nest) through an open Cast client, FCast; no Google SDK                                                              |
| [M27 Add-on protocol v2](milestones/m27.md)          | Done        |           6 | Settings pages for add-ons, add-on sign-in, health checks, protocol versioning                                                                                       |
| [M28 F-Droid](milestones/m28.md)                     | In progress |           2 | Reproducible APKs, an F-Droid listing, signed checksums on the site                                                                                                  |
| [M29 Sleep and links](milestones/m29.md)             | Done        |          10 | Sleep timer until end of chapter or episode, shake to extend, retry `/resolve` on 403 and 410                                                                        |
| [M30 Scrobbling](milestones/m30.md)                  | Done        |           5 | `POST /scrobble` in the app, Hardcover and gPodder add-ons, a “Want to read” row on Home                                                                             |
| [M31 Discover 2](milestones/m31.md)                  | Done        |           7 | “Playable only” filter, source badges on covers, alerts when a wanted book gets a source                                                                             |
| [M32 Audnexus](milestones/m32.md)                    | Done        |           4 | Narrators, series and chapters from Audnexus in the Catalog add-on                                                                                                   |
| [M33 Everyday Android](milestones/m33.md)            | Done        |          14 | Wear OS controls, car mode, bedtime sleep timer; nothing that needs Google Play services                                                                             |
| [M34 Importers](milestones/m34.md)                   | Done        |           7 | Goodreads CSV, AntennaPod and Smart AudioBook Player backups                                                                                                         |
| [M35 Add-on trust and art](milestones/m35.md)        | Done        |           3 | Permission view before install, an artwork resource for covers                                                                                                       |
| [M36 Jellyfin](milestones/m36.md)                    | Done        |           5 | Jellyfin as a source, next to Audiobookshelf                                                                                                                         |
| [M37 Kids profile](milestones/m37.md)                | Done        |           4 | A profile with its own library and no add-on installation                                                                                                            |
| [M38 Add-ons in the app](milestones/m38.md)          | Done        |           5 | Sandboxed JavaScript add-ons with network only to declared hosts, for LAN sources                                                                                    |
| [M39 Precise seeking](milestones/m39.md)             | Done        |           4 | Bookmarks on the progress bar with snapping, fine scrubbing and jump-to-time for long books                                                                          |
| [M40 First release](milestones/m40.md)               | In progress |             | Beta with everything, test round 2 on the phone, fixes, a stable `v0.1.0`                                                                                            |
| [M41 Audiobookshelf](milestones/m41.md)              | Done        |           7 | Audiobookshelf libraries as a source, with progress synced both ways                                                                                                 |
| [M42 Accessibility](milestones/m42.md)               | Done        |          23 | TalkBack, large text, contrast, focus order, right-to-left layouts                                                                                                   |
| [M43 Big libraries](milestones/m43.md)               | Done        |           5 | 10,000 books: start-up, lists, indexes, scan speed, bundle size                                                                                                      |
| [M44 Tablet and desktop](milestones/m44.md)          | Done        |           8 | Two panes on wide screens, landscape player, keyboard shortcuts on the web                                                                                           |
| [M45 Trim silence](milestones/m45.md)                | Done        |          12 | Chapters from silences for books without them, intro and outro skipping per podcast                                                                                  |
| [M46 Recommendations](milestones/m46.md)             | Done        |           4 | “Because you finished …” rows worked out on the device                                                                                                               |
| [M47 Diagnostics](milestones/m47.md)                 | Done        |           3 | Opt-in local log and health, exported for bug reports; nothing collected                                                                                             |
| [M48 More languages](milestones/m48.md)              | Done        |           6 | Contribution flow for translators, native Android text, landing page in Malay                                                                                        |
| [M49 Artwork badges](milestones/m49.md)              | Done        |           5 | Rating and progress badges drawn by the app on add-on artwork                                                                                                        |
| [M50 Casting 2](milestones/m50.md)                   | Done        |          10 | Casting that survives a locked phone: foreground service, sleep timer, finish and Up Next on receivers                                                               |
| [M51 Background accounting](milestones/m51.md)       | Done        |           7 | Stats and scrobbles from the playback service when the app is swiped away                                                                                            |
| [M52 Sync upkeep](milestones/m52.md)                 | Done        |           4 | Snapshots that compact the sync log, expiry of idle groups                                                                                                           |
| [M53 Storage choices](milestones/m53.md)             | Done        |          11 | Download location, covers from server folders, Atom feeds, export to a file                                                                                          |
| [M54 Faster builds, smaller APKs](milestones/m54.md) | Done        |           9 | Build unsigned with caches and sign separately; one APK per CPU type                                                                                                 |
| [M55 Light landing page](milestones/m55.md)          | Done        |           4 | The site and docs in a light theme too, following the system, with a switch                                                                                          |
| [M56 Your copy, linked](milestones/m56.md)           | Done        |           7 | Books found in Discover linked to your own copy on a folder, WebDAV, S3 or a media server                                                                            |
| [M57 Add-ons as library sources](milestones/m57.md)  | Done        |           9 | In-app add-ons with sealed logins, stream headers and library scans; bundled ones in “Add a server”                                                                  |
| [M58 Navidrome and Subsonic](milestones/m58.md)      | Done        |           8 | A bundled add-on for Subsonic-API servers: library, streams, bookmarks                                                                                               |
| [M59 Plex and Emby](milestones/m59.md)               | Done        |          11 | Bundled add-ons for two more media servers, places both ways                                                                                                         |
| [M60 Internet Archive](milestones/m60.md)            | Done        |           5 | A hosted add-on for public-domain audio on archive.org beyond LibriVox                                                                                               |
| [M61 Open Library reading log](milestones/m61.md)    | Done        |           8 | A scrobble add-on marking books read or reading on Open Library                                                                                                      |
| [M62 SMB and SFTP](milestones/m62.md)                | Done        |          11 | Built-in sources for NAS shares and plain servers, on Android                                                                                                        |
| [M63 Playback fixes](milestones/m63.md)              | Done        |          10 | Small fixes in the playback service and the player, left from earlier reviews                                                                                        |
| [M64 Library fixes](milestones/m64.md)               | Done        |          16 | Covers from image files, and folder scans, tags, downloads and matching: fixes left from earlier reviews                                                             |
| [M65 Server sources 2](milestones/m65.md)            | Done        |          15 | Outboxes, narrators and series, and steadier places for the media servers                                                                                            |
| [M66 Add-on protocol 3](milestones/m66.md)           | Done        |          12 | Editions, settings for every route, paging, more scrobble events and upkeep of first-party add-ons                                                                   |
| [M67 Web app 2](milestones/m67.md)                   | Done        |           9 | Faster saves, covers from servers and steadier media keys in the web app                                                                                             |
| [M68 Sync fixes](milestones/m68.md)                  | Done        |           5 | Quieter scans, the source choice synced, and sturdier snapshots and expiry                                                                                           |
| [M69 Casting 3](milestones/m69.md)                   | Done        |           9 | Outro skipping, smart rewind and measured timings on receivers, Cast device authentication                                                                           |
| [M70 Release upkeep](milestones/m70.md)              | Done        |           5 | Smaller OTA updates, a pinned signing toolchain, F-Droid update checks and other pipeline fixes                                                                      |
| [M71 App polish](milestones/m71.md)                  | Done        |          13 | Small fixes on Home, the Library, the Player and Settings, left from earlier reviews                                                                                 |
| [M72 Languages 2](milestones/m72.md)                 | Done        |           7 | Native errors, made-up chapter titles, dates and numbers in the profile’s language                                                                                   |
| [M73 Landing page polish](milestones/m73.md)         | Done        |           2 | Theme switch announcements, one shared hidden class, narrow screens and escaped holes                                                                                |
| [M74 Car and widget 2](milestones/m74.md)            | Done        |          11 | Car mode with the player's look, phone covers in Android Auto, your cars, a learned battery estimate                                                                 |
| [M75 Podcasts 3](milestones/m75.md)                  | Done        |           4 | More Podcasting 2.0 tags, Atom content and logging from the background refresh                                                                                       |
| [M76 Hardcover catalogs](milestones/m76.md)          | Done        |           8 | Trending books, featured lists and your own Hardcover lists as catalogs, on your own token                                                                           |
| [M77 Hide from library](milestones/m77.md)           | Done        |          15 | Hide items from the library and bring them back; suggestions to hide what looks like music                                                                           |
| [M78 Casting 4](milestones/m78.md)                   | Done        |          11 | Speaker groups across protocols, and Cast device authentication enforced                                                                                             |
| [M79 Library by progress](milestones/m79.md)         | Done        |           4 | The Library in three groups, In progress, Not started and Finished, each in its own order                                                                            |
| [M80 App polish 2](milestones/m80.md)                | In progress |           7 | A zoomed scrubber, matched covers kept offline, faster web saves, player tools at 320 dp                                                                             |
| [M81 Test round 2](milestones/m81.md)                | Planned     |             | A full phone round over adb and the fixes it finds, on the way to v1.0.0                                                                                             |
| [M82 First start](milestones/m82.md)                 | Done        |          10 | A first start that helps: choose a folder or a server, suggested add-ons, helpful empty states                                                                       |
| [M83 Accessibility 2](milestones/m83.md)             | Done        |          10 | One pass over every screen with TalkBack, large text and contrast                                                                                                    |
| [M84 Better sound](milestones/m84.md)                | Done        |          12 | Voice boost, skip silence and even loudness between books                                                                                                            |
| [M85 Chapters and bookmarks 2](milestones/m85.md)    | Done        |          10 | Edit chapter names and times, notes on bookmarks, share a short clip                                                                                                 |
| [M86 Sleep 2](milestones/m86.md)                     | Done        |          14 | Shake for more time as a setting, a bedtime routine with its volume, back to when you last used it                                                                   |
| [M87 Stats and year in sound](milestones/m87.md)     | Done        |           7 | Listening time, finished books and a year overview, worked out on the phone                                                                                          |
| [M88 Podcasts 4](milestones/m88.md)                  | Done        |           8 | Chapter images, soundbites in the player, clips that stop at their end, shared places in episodes                                                                    |
| [M90 Web app 3](milestones/m90.md)                   | Done        |           9 | Offline downloads in the browser, a better installed app, desktop keys                                                                                               |
| [M91 iOS decision](milestones/m91.md)                | Done        |             | A decision on iOS: what an App Store app would mean for Lelap                                                                                                        |
| [M92 Hardcover sign-in](milestones/m92.md)           | Done        |           7 | Sign in to Hardcover instead of pasting a token                                                                                                                      |
| [M93 Developer docs 2](milestones/m93.md)            | Done        |           3 | A real guide to building an add-on, sample source files and shared page styling                                                                                      |
| [M94 Tests against real servers](milestones/m94.md)  | Done        |           1 | WebDAV and S3 servers in CI, and an emulator smoke test of the app                                                                                                   |
| [M95 Self-hosting 2](milestones/m95.md)              | Done        |           3 | One-command setup, a small admin page and backup guides                                                                                                              |
| [M96 Security review 2](milestones/m96.md)           | Done        |           7 | A second audit of what landed since M19, its fixes, and an SBOM with each release                                                                                    |
| [M97 Landing page 3](milestones/m97.md)              | Done        |           4 | Drawn phone screens checked against reference shots of the app, a changelog page and help                                                                            |
| [M98 Developer verification](milestones/m98.md)      | In progress |           4 | Google's developer verification for sideloaded apps                                                                                                                  |
| [M99 Languages 3](milestones/m99.md)                 | Done        |          13 | Media3's own notification texts, saved English chapter names, raw native error details                                                                               |
| [M100 Server sources 3](milestones/m100.md)          | Done        |           9 | Places sent while the app is closed, Plex addresses that follow the server, a login that never follows a redirect off it                                             |
| [M101 Better sound 2](milestones/m101.md)            | Done        |           9 | Skip silence and even loudness on the web, and steadier skip silence accounting                                                                                      |
| [M102 Add-on protocol 4](milestones/m102.md)         | In progress |          12 | Ratings, Android finish sessions, scrobblers on the SDK's configure and catalog upkeep                                                                               |
| [M103 Podcasts 5](milestones/m103.md)                | Done        |           7 | Alternate enclosures, podcast:integrity checks, chapter images on the lock screen                                                                                    |
| [M104 Security hardening 3](milestones/m104.md)      | Done        |          10 | What M96's audit left: LAN addresses for add-ons, discovery, SMB signing, SDK sealing                                                                                |
| [M105 App polish 3](milestones/m105.md)              | In progress |           9 | What M80 left: podcast “new” badges, covers by their first bytes, a zoom key, chapter titles read again                                                              |
| [M106 Speed and battery](milestones/m106.md)         | Done        |          12 | The web app shows 10,000 books in 0.34 s instead of 0.85 s with 47 MB less, fewer wakeups while playing, budgets in the bench                                        |
| [M107 Car and Bluetooth 3](milestones/m107.md)       | Done        |           9 | Car mode sideways on phones, covers granted per car app, headphone drain counted once                                                                                |
| [M108 Themes](milestones/m108.md)                    | Done        |          11 | Themes beyond the night theme, an accent colour, high contrast, and themes shared as a file                                                                          |
| [M109 Series and reading order](milestones/m109.md)  | Done        |           7 | Reading order within a series, "Next in the series" when a book ends, missing volumes shown                                                                          |
| [M110 Upkeep](milestones/m110.md)                    | Done        |           2 | First start leftovers, scan and play in the emulator test, developer setup fixes                                                                                     |
| [M111 Podcasts 6](milestones/m111.md)                | Done        |           4 | A show's place on a map and podcast:value shown as information                                                                                                       |
| [M112 Lists 2](milestones/m112.md)                   | Done        |          10 | Play a list from start to end, books and episodes mixed, building on M16's lists                                                                                     |
| [M113 Big screens 2](milestones/m113.md)             | Done        |          10 | What M44 left: foldables, a third column, resizable panes, drag to lists, no stretched screens                                                                       |
| [M114 Add-on test kit](milestones/m114.md)           | Done        |           2 | A command in the SDK that checks an add-on against protocol v1 and says what's wrong                                                                                 |
| [M115 Series 2](milestones/m115.md)                  | In progress |           6 | Series leftovers from M109; hidden volumes, streamed books on other devices, faster lists                                                                            |
| [M117 Themes 2](milestones/m117.md)                  | Done        |           5 | High contrast in theme files, a file theme's own accent in car mode, and a live theme switch                                                                         |
| [M118 App polish 4](milestones/m118.md)              | Done        |           4 | What M105 left for a decision or a sample: suggestion covers, Plex library list; Library reads moved to M126                                                         |
| [M119 Lists 3](milestones/m119.md)                   | Done        |          11 | Lists in Android Auto, Previous in list off the phone, the list on the widget, lighter reads                                                                         |
| [M120 Big screens 3](milestones/m120.md)             | Done        |          11 | What M113 left: drag to a list on Android and from catalog tiles, drop on the Library's list cards                                                                   |
| [M121 Podcasts 7](milestones/m121.md)                | Done        |           7 | Integrity checks for web downloads, the smaller file with the app closed, chapter images on the web                                                                  |
| [M122 Better sound 3](milestones/m122.md)            | Done        |           7 | Skip silence on the web for M4B, Opus, Vorbis and FLAC, from the stream the element already reads                                                                    |
| [M123 Server sources 4](milestones/m123.md)          | Done        |          11 | Add-on servers' places with the app closed, sent after each pause; located addresses for books started without the app                                               |
| [M124 Languages 4](milestones/m124.md)               | Done        |           7 | Chapter names that follow a language switch at once, typed chapter names kept, the last English failure texts                                                        |
| [M125 Casting 5](milestones/m125.md)                 | Done        |          16 | An FCast receiver that goes silent, Cast on the web, bedtime volume while casting, remembered speaker groups, “Connect anyway” pinned by certificate                 |
| [M126 Speed and battery 2](milestones/m126.md)       | Done        |           6 | A Library that rereads only the books that changed (1.7 ms instead of 47), 233 KB less JavaScript at the web app's start, start marks on Android                     |
| [M127 Series 3](milestones/m127.md)                  | Done        |           6 | Whole series from Wikidata, in release order, with the books the library lacks by title                                                                              |
| [M128 OPDS](milestones/m128.md)                      | Done        |           8 | Any OPDS catalog as a source, such as a Calibre content server at home or a library's open catalog                                                                   |
| [M130 BookWyrm](milestones/m130.md)                  | Done        |           5 | The listener's public BookWyrm shelves as catalog rows, from their own instance                                                                                      |
| [M131 Lepak](milestones/m131.md)                     | Done        |           6 | Free Malay, Indonesian and Singaporean podcasts from Podcast Index by language, in rows Cerita, Sembang, Sejarah and Singapura                                       |
| [M132 Open lectures](milestones/m132.md)             | Done        |           6 | 37 complete Open Yale Courses as books, one lecture per part, with Yale's credit and licence on every course                                                         |
| [M133 Settings 2](milestones/m133.md)                | Done        |           8 | Settings as eight groups, each line saying what is set now and opening its own page                                                                                  |
| [M134 Better sound 4](milestones/m134.md)            | Done        |          11 | The sound effects on cast receivers through a stream the phone renders; skip silence on the web for variable-bitrate MP3 in Chrome, and MP3's encoder delay measured |
| [M135 OPDS 2](milestones/m135.md)                    | Done        |           4 | What M128 left: Digest logins for audio, OPDS Progression places, a feed's summary, language and series                                                              |
| [M136 Lecture transcripts](milestones/m136.md)       | Done        |           4 | Yale's transcripts for Open lectures on the transcript screen, through a stream part's transcripts                                                                   |
| [M138 Playback history](milestones/m138.md)          | Done        |          13 | A short log per book of plays, pauses, skips, seeks, chapter jumps and sleep timer stops, so one tap undoes an accidental jump                                       |
| [M139 Casting 6](milestones/m139.md)                 | Done        |           5 | Receiver waits tuned per receiver from its own measured timings, and the leading speaker leaving a group hands over to the next                                      |
| [M140 App polish 5](milestones/m140.md)              | Done        |           9 | Add-ons page order, dialogs on wide screens, one copy of each screen, fewer player tools, streamed lengths                                                           |
| [M141 Web app updates](milestones/m141.md)           | Done        |           5 | An open tab of the web app offers a new deploy with a Reload button                                                                                                  |
| [M142 Status page](milestones/m142.md)               | Done        |           3 | A scheduled Worker checks the site, the web app and each service, and shows a status page                                                                            |
| [M144 SDK 0.6](milestones/m144.md)                   | Done        |             | Publish revisions 10 to 13 as @lelap/sdk 0.6, with waitUntil, field links and groups, credential helpers and a fetch mock                                            |
| [M145 Upkeep 2](milestones/m145.md)                  | Done        |          10 | Small correctness leftovers from M102, M117, M121, M127, M136, M138 and M83, gathered from Future goals                                                              |
| [M146 Home and away addresses](milestones/m146.md)   | Done        |           5 | Audiobookshelf, Jellyfin and WebDAV with a home and an outside address, switching to the one that answers                                                            |
| [M147 Play by voice](milestones/m147.md)             | Done        |          10 | “Play X on Lelap” through the Assistant and Android Auto's voice search                                                                                              |
| [M148 UI consistency 1](milestones/m148.md)          | Done        |           8 | Shared header, button, empty and error states, notice and text field, swapped in on every screen                                                                     |
| [M149 UI consistency 2](milestones/m149.md)          | Done        |          15 | One tab header with Settings everywhere, a wider desktop rail, clear settings rows, a type scale and a copy pass                                                     |
| [M150 Better sound 5](milestones/m150.md)            | Done        |           6 | Skip silence on the web for VBR MP3 in Firefox, MP3 seeks measured per browser, time saved while casting rendered, a speaker joining a rendered group                |
| [M151 Snappy navigation](milestones/m151.md)         | Done        |           6 | Switching tabs and opening Settings without a wait: timed, then hidden screens frozen                                                                                |
| [M152 Add-on protocol 5](milestones/m152.md)         | Done        |           7 | Revision 14 — streams that are still preparing, parts without lengths, a second look for slow answers, stream format, language and release                           |
| [M153 Stream choice](milestones/m153.md)             | Done        |           5 | The item page sorts streams from every add-on by the listener's formats and languages and merges the same release                                                    |
| [M154 Live streams](milestones/m154.md)              | Done        |          10 | A live flag on streams — no place, progress or downloads, now-playing from ICY and ID3, HLS playback                                                                 |
| [M155 Preparing in the player](milestones/m155.md)   | Done        |           7 | What M152 and M153 left to the player — preparing audio while playing, seeking past unmeasured parts, chapters once measured, the next copy on failure               |
| [M156 Add-on protocol 6](milestones/m156.md)         | Done        |           7 | Revision 15 — the app tells add-ons its revision, a minimum app revision, 426 Upgrade Required                                                                       |
| [M157 Folders as podcasts](milestones/m157.md)       | Done        |           9 | A folder of episode files shown as a podcast, each episode marked played on its own, switched back and forth without losing progress                                 |
| [M158 Folders as podcasts 2](milestones/m158.md)     | Done        |          10 | Skip played episodes with the app closed, single episodes in Up Next, swipe to mark, honest Library progress                                                         |
| [M159 Upkeep 3](milestones/m159.md)                  | Done        |          11 | M40's open small fixes: add-on answers kept for their cacheMaxAge, health kept across starts, old updates removed, offline transcripts, car mode's Previous chapter  |
| [M160 Folders as podcasts 3](milestones/m160.md)     | Planned     |             | Several episodes of one folder in Up Next, skipping while casting, the player's timeline for one episode                                                             |
| [M161 Google Play](milestones/m161.md)               | In progress |           5 | A Play build of the app (AAB, no self-updater) on the existing key, the store listing and the landing page's Play card                                               |

<!-- milestones:end -->

The first stable release is `v0.1.0`, shipped by [M40](milestones/m40.md) with everything built so
far. `v1.0.0` follows once no open check is left in a milestone file without a reason next to it.

## Future goals

Ideas without a number or a place in the order yet. One becomes a milestone, with its own file,
when it is planned.

- **A slow speaker joining a rendered group:** its catch-up may take two loads, and a seek during
  them waits behind both; a speaker needing over 12 s a load is then dropped (M150's review).
- **“Still preparing” for a part waited on ahead:** when the next part's 10-minute wait runs out
  while the part before it still plays, the player shows its generic error instead of saying the
  source is still preparing (M155's review).
- **A 426 heard by Android's voice search:** the playback service asks add-on search catalogs
  itself, so a `426` it meets there is only a failed search and is asked again; the app learns of
  it on its next request and leaves the add-on out from the next car library it hands over
  (M156's review).
- **Metadata from Google Books:** fill missing descriptions, covers, genres and years from the Google
  Books API in the Catalog add-on, as the metadata rule in the brief allows. Planned as M137 on
  2026-11-19, then set aside the same day: Google's terms require its mark and a link beside every
  field and forbid lasting copies (so no Google fields in downloads or sync), it has no narrators or
  lengths, and its coverage of Danish editions is unknown until a key exists. Apple's iTunes Search
  API is out unless a store link is shown beside its data. M137 is left unused.
- **Kotlin tests for the fold and headless modules in CI:** `:lelap-fold:testDebugUnitTest` (M113)
  and `:lelap-headless:testDebugUnitTest` (M123) pass locally but aren't in the `android-unit-tests`
  job's Gradle line in `ci.yml`. Adding them doesn't change when the job runs; waiting on the
  maintainer's yes, since it edits CI.
- **Wear OS:** control playback from the watch (tile and app: play, pause, skip, the sleep timer),
  and maybe play downloads on it. Was M89; set aside on 2026-11-18 until there is a watch to test
  on.
- **Smart AudioBook Player bookmarks (left from M34, then M118):** bookmarks are a paid feature in
  that app, so no sample with known places has turned up. The one public sample is a `<root>` of
  `<bookmark>` elements, each with `<title/>`, `<description/>`, `<fileName>` and
  `<filePosition>` (141 for a preface), and whether `filePosition` is seconds or milliseconds is
  unknown. The import waits for someone to send a real `bookmarks.sabp.xml` with places they
  know.
- **Podcasting 2.0, soundbites as clips (left from M75):** play a soundbite as a clip that stops at
  its end. Weighed on 2026-11-20: alternate enclosures and `podcast:integrity` were dropped, since
  few feeds carry them and a picker for them is an option almost nobody would use. Value-for-value
  payments would move money and need a decision first.
- **Web text size (from M83):** the web app ignores the browser's default text size, since
  react-native-web sets sizes in pixels. Zooming works, so this waits until someone asks.
- **Series from Hardcover (from M127):** Hardcover's series for listeners who connected Hardcover
  with their own token, to fill what Wikidata lacks (Department Q's book 10, years it doesn't
  have).
- **BookBrainz (skipped, M129 left unused):** BookBrainz's API gives a series' books without their
  positions, and the app takes meta from the first add-on that answers, so a second metadata source
  for Open Library works would never be used. Worth another look if both change.
- **BookWyrm reading status (from M130):** start, finish and stopped reading as the listener plays,
  once BookWyrm ships a client API with its own sign-in
  ([issue #785](https://github.com/bookwyrm-social/bookwyrm/issues/785)). Until then the add-on
  only shows shelves: no password, no posting of the site's forms.
- **BookWyrm covers from RSS (from M130):** on an instance that requires signed GET the shelves come
  from RSS, which has no covers; matched books get Open Library's. BookWyrm's `search.json`, allowed
  there, could give the rest theirs, at one more request a book.
- **“More like this” and “I have N hours”:** what is left of Taste 2 after it was weighed on
  2026-11-20. Separate story and narration ratings and “why this pick” were dropped: a second
  rating doubles every rating control for a distinction few listeners make.
- **Saving on the web off the main thread (after M126):** a save fingerprints the 49 MB test
  database in about 27 ms on a Mac, more on a phone's browser. A worker could do it, or SQLite's
  own page list could say which chunks changed.
- **Home and away addresses for SMB and SFTP (after M146):** WebDAV, Jellyfin and Audiobookshelf
  servers take a second address; SMB and SFTP don't, as their listing and streams run in native
  code (`modules/netfs`) and would need their own probe and their own way to move a stream.
- **Home and away addresses, the rest (after M146):** the web player's `updateBook` keeps its
  files, so a book in the browser doesn't follow the address, and the web only notices coming
  online, not a new network; a switch from one Wi-Fi to another without a drop between is noticed
  only when a stream fails; and a download's cover is fetched only from the address in use when it
  was queued (M159 moved the files themselves).
- **Add-on answers kept for less than five minutes (after M159):** the app keeps an answer as long
  as its `cacheMaxAge` says, but the screens' own cache still keeps any answer five minutes, so a
  shorter age only counts from there.
- **Over-the-air updates from before M159:** the release workflow removes only updates it listed
  in `ota/history.json`, which began with M159; older ones stay in the downloads bucket until
  someone removes them by hand from Cloudflare's dashboard.

Weighed on 2026-11-20 and left out, so they don't come back without a new reason: community skins
and players (theme files of colours already cover looks, and skins would be a plugin surface to
keep stable); following authors and narrators (the open catalogs have no reliable new-release
data for audiobooks, so the row would be mostly empty); on-device transcripts for local files (a
large model and the battery for a feature few would turn on). The UI review became M148 and M149, so M143 is left unused. A second server address, voice search and the small leftovers became [M146](milestones/m146.md), [M147](milestones/m147.md) and
[M145](milestones/m145.md).

## Environments

| Environment | When     | What                                                                                                                                                                      |
| ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local dev   | Now      | `pnpm dev:site`; `wrangler dev` simulates D1, R2 and KV offline.                                                                                                          |
| Production  | Now      | Merges to `main` deploy the site (and later the PWA).                                                                                                                     |
| PR previews | Optional | Pages branch deploys at `<branch>.lelap-site.pages.dev`; only for branches in this repository, since forks get no secrets.                                                |
| Staging     | From M7  | A `staging` environment in each service's `wrangler.toml` with its own D1 and R2. Merges to `main` deploy services to staging, `v*` tags (beta and stable) to production. |
| Beta        | From M8  | expo-updates `beta` channel and pre-release tags (`v1.2.0-beta.1`) publishing `beta.json`; testers opt in from the app's settings.                                        |

## Before the first public release

- Check Google's developer verification requirements for sideloaded apps.
- Decide on F-Droid: reproducible builds or F-Droid's own signing key. No separate flavor is
  needed: casting ([M26](milestones/m26.md)) uses open protocols, not the Google Cast SDK.
- Review the terms and privacy pages.
- Publish the add-on SDK under MIT.
