# Phone tests

How to run a round of open checks on a phone, and a log of the rounds so far. The checks themselves
live in each milestone file under `## Open checks` in [`milestones/`](milestones/); this file
holds no list of its own.

## How to run a round

### Setup

- A signed release APK (debug builds don't bundle JavaScript), installed on the Pixel over USB.
- Wi-Fi on, and the `Audiobooks` folder chosen in the app.

### Which checks

Each open check is tagged: `(agent)` when an agent can run it with a USB phone or emulators,
`adb`, desktop browsers and test servers it starts itself, `(you)` when it needs the maintainer
(calls, headphones, the car, speakers, listening by ear, real accounts and servers, a second
device, a release tag).

```sh
pnpm checks --agent # what an agent can run now
pnpm checks --you   # what needs the maintainer
pnpm checks         # everything, by milestone
```

Start with whether the release build starts and plays at all, then playback, downloads and
offline, the background engine, sync on one device, and UI features.

### Useful adb commands

- Install and start: `adb install -r <apk>`, `adb shell am start -n app.lelap/.MainActivity`,
  crashes in `adb logcat -b crash`.
- Screens: `adb exec-out screencap -p > shot.png`, labels with `adb shell uiautomator dump`.
- Media: `adb shell input keyevent KEYCODE_MEDIA_PLAY_PAUSE` (also `_PLAY`, `_PAUSE`, `_NEXT`,
  `_PREVIOUS`); state and position in `adb shell dumpsys media_session`.
- Screen off: `adb shell input keyevent KEYCODE_SLEEP`, back on with `KEYCODE_WAKEUP`.
- App gone: swipe it from recents, or `adb shell am kill app.lelap` (process only) and
  `adb shell am force-stop app.lelap` (stops the service too).
- Network: `adb shell cmd connectivity airplane-mode enable|disable`,
  `adb shell svc wifi disable|enable`.
- Charger: `adb shell dumpsys battery unplug`, back with `adb shell dumpsys battery reset`.
- Files: `adb push <file> /sdcard/Download/` for imports, `adb shell mv` inside
  `/sdcard/Audiobooks`.

### Recording results

- A check that passes: tick it in its milestone file (`- [x]`) with the date and a short result
  if it helps (`21.7 s → 16.7 s after 2 min`), then run `pnpm roadmap` so the table's count
  follows.
- A check that fails: leave it open, fix the bug in its own pull request, and note the PR in the
  round's entry below.
- Add an entry for the round below. Dated entries stay as they were.

## Rounds

### Round 1 (2026-11-17)

- **Build:** release build from `main`, on a Pixel 10 Pro XL (Android 17).
- **Passed:** 19 checks, among them the release APK installing over the debug build, Home, Search
  and playback against the deployed catalog, media keys, the pause journal, smart rewind,
  bookmarks, a downloaded book in airplane mode, the Up Next hand-over with the app closed, the
  Player's icons and TalkBack names. One check passed on the emulator: ducking during a call.
- **Found and fixed** in [#64](https://github.com/lelap-app/lelap/pull/64) and
  [#66](https://github.com/lelap-app/lelap/pull/66): sleep timer as a list; Library title under
  the status bar; streaming books not dimmed offline; lists stale while playing; episode menu as a
  system dialog; “Book” for episodes; same-named add-ons in messages; search waiting for the
  slowest add-on; sheets hidden behind the keyboard; the speed button's spoken name.
- **Not bugs:** no battery prompt (Lelap was already exempt); “LibriVox did not answer” came from
  two leftover `localhost:8787` add-ons on the test phone.

### Round 2 (2026-12-10)

- **Build:** v0.1.1 from GitHub over v0.1.0-beta.8, and a local `play` build of 0.1.2 signed with
  a debug key, each on its own Android 17 emulator (Google APIs image, so `adb root` works on a
  release build). No phone.
- **Passed:** every open agent check of M105 (four), M115 (three) and M161 (one): podcast “new”
  badges with NPR News Now's hourly episodes, catalog covers falling back to their address, series
  tags, hidden volumes and order, the Play build's updates and battery list.
- **Notes:** a release build refuses plain `http` and, on Android 17, LAN addresses, so a test feed
  served from the Mac doesn't reach it; a public feed that publishes hourly does. Real titles take
  series numbers from the catalog, so series checks use made-up titles.

### Round 3 (2026-12-19)

- **Build:** release builds of `main` at 0.1.3 and later, signed with a test key, on an Android 17
  emulator (Google APIs image). No phone. A test add-on server on the Mac, reached through
  `adb reverse`, gave the add-on checks their waits, errors and copies.
- **Passed:** 134 checks, ticked in their milestone files with what was seen.
- **Found and fixed:** a folder's square picture is its cover
  ([#355](https://github.com/lelap-app/lelap/pull/355)); touch targets under 48 dp
  ([#356](https://github.com/lelap-app/lelap/pull/356)); an empty screen when a page already open
  further back is opened again ([#357](https://github.com/lelap-app/lelap/pull/357)); car mode's
  buttons without size or border ([#358](https://github.com/lelap-app/lelap/pull/358)); the first
  chapter's name for a book loaded in a later one
  ([#359](https://github.com/lelap-app/lelap/pull/359)); the next copy of a release never played
  ([#360](https://github.com/lelap-app/lelap/pull/360)); a shared place near the start of a book
  without lengths began too early ([#361](https://github.com/lelap-app/lelap/pull/361)); the back
  button on Stats ([#362](https://github.com/lelap-app/lelap/pull/362)); car mode turned sideways
  ([#363](https://github.com/lelap-app/lelap/pull/363)); a started scan that said “Waiting to
  start.” ([#364](https://github.com/lelap-app/lelap/pull/364)); chapters seconds late after a
  paused scan ([#365](https://github.com/lelap-app/lelap/pull/365)); a bookmark and a shared place
  that began 5 to 15 s early ([#367](https://github.com/lelap-app/lelap/pull/367)); a book marked
  as finished by switching to a profile with nothing played
  ([#369](https://github.com/lelap-app/lelap/pull/369)); car mode and the player on small screens
  ([#371](https://github.com/lelap-app/lelap/pull/371)); the 4x2 widget that kept the 4x1 layout
  on an upright phone ([#372](https://github.com/lelap-app/lelap/pull/372)).
- **Removed as obsolete:** a phone turned sideways (M44) and Discover turned sideways (M71), since
  only car mode turns on a phone (M107); eight tools in the player's row (M88), since M140 moved
  most under More; the leftover `localhost:8787` add-ons (M3), a one-off for the first test phone;
  scans waiting under 15 % battery (M45), replaced by M85's battery checks. Ten others were
  reworded after the app's present labels and places.
- **Notes:** no timings were taken; the Mac was busy with other work. Moving the emulator's clock
  forward for the bedtime checks left books “last played” in the future, so the player kept coming
  back to them afterwards; put those times right before going on.

### Round 4 (2026-12-21)

- **Build:** release builds of `main` at 2167869e, signed with a test key and trusting a test
  certificate, on two Android 17 emulators; the official 0.1.0-beta.16, 0.1.0 and 0.1.4 for the
  update and link checks; the web app and sync server from the same commit, run locally, in desktop
  Chrome. No phone. In Docker on the Mac: Nextcloud, WebDAV, MinIO, SMB, SFTP, Jellyfin 12.4 and
  10.8.13, Audiobookshelf 2.39, Navidrome and Calibre, over https through `adb reverse`.
- **Passed:** 53 of the 54 checks taken over from the maintainer on 2026-12-21, two of them only
  with a fix below. The Android Auto half of M58's was not run, as there is no car.
- **Failed:** restoring a backup (M16) brings back everything only when the servers are added first,
  and nothing for books from an add-on server.
- **Found and fixed:** no covers or chapters from a server with a Digest login
  ([#391](https://github.com/lelap-app/lelap/pull/391)); a new kids profile left the grown-up's
  books in Android Auto's list ([#392](https://github.com/lelap-app/lelap/pull/392)); TalkBack read
  a running sleep timer as only a time, and stopped at the add-ons' hidden page
  ([#393](https://github.com/lelap-app/lelap/pull/393)).
- **Left for later:** in Later of M6, M10, M16, M19, M36, M104 and M123. The largest: home servers
  on plain http are refused, though the forms suggest such an address (M19);
  an add-on server's places don't restore or sync (M16); a Jellyfin login that stops working is not
  shown (M36).
- **Notes:** `adb reverse` keeps working in airplane mode, so remove it before an offline check.
  TalkBack ignores `adb shell input` and is switched off by `uiautomator`: write the touches to the
  emulator's touchscreen in `/dev/input`, and read what it says from its log at level verbose. A
  hand-off between devices is only offered from 30 seconds' difference.

### Round 5 (2026-12-23)

- **Build:** 0.1.5 from its tag and the 0.1.6 release branch, built locally and signed with the same
  debug key, on two Android 17 emulators. The update from 0.1.5 with a Subsonic server (M16), against
  a stand-in that answers as Navidrome 0.64 does and the sync service run locally. Not on a phone,
  and not against a real server.
- **Passed:** updated in the middle of playback, at 2:13; it went on at 2:14 from the download, in
  flight mode. The bookmark, tag, Up next and download were kept. A second device that joined first
  and got the server afterwards had all of it but the download after the scan, with the server's own
  bookmark deleted. Playback went on with the screen off (2:19 to 2:37), and the first device then
  went on from the second's place. No crashes, and the two APKs ask for the same permissions.
- **Not tried:** an export, a reinstall and an import; a list; Plex, Emby, OPDS and HTTP folder.
- **Notes:** a home sync server on plain http is refused unless a server at the same address was
  added in the app, and the Sync page then shows the raw “fetch failed: …”. The pairing code's
  countdown keeps `uiautomator dump` from finding an idle screen; take a screenshot.

### Round 6 (2026-12-23)

- **Build:** release builds of the 0.1.6 code with the dependency updates of
  [#406](https://github.com/lelap-app/lelap/pull/406), signed with a debug key, on one Android 17
  emulator. The fixes below were added as they came. Made-up books and shows from small servers on
  the Mac: WebDAV, a stand-in for Navidrome, a podcast feed and an add-on whose links die. Not on a
  phone, and not against a real server.
- **Passed:** 55 checks, first those where a listener could lose a place, a download or a login:
  M2, M3, M4, M5, M9, M10, M16, M24, M29, M47, M53, M63, M64, M65, M82, M100, M123 and M128. Three
  of them only with a fix below.
- **Found and fixed:** downloads inside the library folder came in as extra books
  ([#429](https://github.com/lelap-app/lelap/pull/429)); a download that finished after the folder
  changed was fetched again ([#431](https://github.com/lelap-app/lelap/pull/431)); a pause with
  Lelap closed didn't always reach the server, and a late place could replace a newer one
  ([#434](https://github.com/lelap-app/lelap/pull/434)); a book that stopped with an error started
  by itself when its download finished, and couldn't be played after a new login until a restart
  ([#435](https://github.com/lelap-app/lelap/pull/435)); a pause while a streamed book waited for
  data wasn't sent ([#437](https://github.com/lelap-app/lelap/pull/437)).
- **Not tried:** the official files of earlier versions (M16's update from 0.1.5, M40), an HTTP
  folder, Android Auto, casting, long listening with the screen off, and a failed download in the
  diagnostics log (M47).
- **Notes:** small wording faults left: importing one podcast says “1 podcasts added”, and a feed
  on plain http shows “fetch failed: …” before the reason. A pause in flight mode counts as late
  after 30 seconds, so wait longer than that before going back online. `uiautomator` finds no idle
  screen when two dumps run at once.

### Round 7 (2026-12-23)

- **Build:** 0.1.6 from its tag and the 0.1.7 release branch, built locally with the same debug key
  and a local sync server's address, on one Android 17 emulator. A stand-in WebDAV server on the
  Mac asks for a login and redirects every file to a second address. The other device was
  `packages/core` in Node, which derives the pairing key in JavaScript. Not on a phone, and not
  against a real server.
- **Passed:** updated in the middle of playback, at 1:47 of part 2; the book was there at 1:44,
  paused, and played on from its download without asking the server. The two libraries (a folder on
  the phone and the WebDAV server), the bookmark, the download and the sync group were kept. No
  crashes, and the two APKs ask for the same permissions.
- **A redirected download:** on 0.1.6 the login went along to the second address; on 0.1.7 it did not
  ([#439](https://github.com/lelap-app/lelap/pull/439)), and the book downloaded.
- **Pairing:** a code took 16.3 s on 0.1.6 and 0.2 s on 0.1.7; joining with a code on 0.1.7 took
  0.2 s until the server was asked ([#440](https://github.com/lelap-app/lelap/pull/440)). It worked
  both ways with the device that uses the JavaScript.
- **Not tried:** the official APKs, an update from 0.1.4 (the version Google Play's page showed that
  day), and casting.
- **Notes:** after “Stop syncing on this device” and joining another device's code, the Sync page
  still shows the code made before, though it has been used. It was so in 0.1.6 too.

### Checks sorted (2026-12-23)

Not a round: nothing was run on a phone. Every open check was read against the code, the tests and
the rounds above. 43 `(you)` and 260 `(agent)` checks became 10 and 146.

- **Joined:** 102 repeated another check, most of them the same thing in a later milestone. One
  check now stands for them, in the milestone that owns the feature, and says what they asked for.
  All the Malay that wants a native reader is one check, in [M48](milestones/m48.md).
- **Settled without a phone:** 40 are ticked as covered, each naming the automated test or the round
  that shows it, and 3 because an earlier round, a live file or another app's source answers them.
- **Removed as outdated:** M19's one-time look after updating to the hardened build, M44's large
  phone turned sideways, and M149's type sizes compared with an older build.

### Round 8 (2026-12-25)

- **Build:** release builds of `main` after 0.1.7 with the fixes below added as they came, signed
  with a throwaway key, on Android 17 emulators: a phone, a 10-inch tablet, a Pixel Fold and a
  6.7" flip phone. Made-up tone books, and LibriVox for the rest. Not on a real phone.
- **Passed:** 16 checks: M107 (car mode), M112, M117, M118, M119, all of M113's and all of M120's.
  Four of them only with a fix below.
- **Found and fixed**, all in [#447](https://github.com/lelap-app/lelap/pull/447): the mini player and covers could stay invisible with
  the phone's animations removed; a slow swipe on a tablet row left a drag behind; a cold start half
  open sometimes missed the fold; a flip phone opened flat laid the app out wider than its screen;
  Cast and More started below the screen on a half-open Pixel Fold; the player's buttons ran past
  the margin in the narrowest pane; folding blanked the cover and closed an open sheet.
- **Not tried:** M106's battery checks, a real foldable, TalkBack.
- **Notes:** `screencap` on a foldable needs `-d <display id>`, or a warning lands in the picture.
  Folding shut locks the phone. Gradle doesn't see a change in `packages/core` alone: add
  `:app:createBundleReleaseJsAndAssets --rerun`, or the APK keeps the old JavaScript. Changing
  `wm density` while the app is open leaves text cut until it restarts.

### Round 9 (2026-12-25)

- **Build:** release builds of `main` after 0.1.7 with the fixes below added as they came, signed
  with a throwaway key, on one Android 17 emulator at phone size. Everything played came from
  stand-ins on the same computer: a podcast feed, an add-on with live stations and a lecture, and
  WebDAV, SMB and SFTP servers, all with made-up tones. Not on a real phone.
- **Passed:** 19 checks: all that were open for an agent in M103, M121, M145, M146 and M154. Three of
  them only with a fix below: the late transcript, the SFTP server's second address and the live
  station in the media controls and on the widget.
- **Found and fixed:** an episode waiting in Up Next, or on the car's shelves, kept the file of an
  earlier Episode file choice; a failed episode download showed neither that it failed nor a way to
  try again on the show's page, and held on to its file after another was chosen; a transcript an
  add-on adds later was kept only on Play or Download, not when its page was opened; a book whose
  server stopped answering moved to the other address but stayed paused; a live station's name was
  missing in the media controls, its widget had skip buttons that did nothing, and its `start` event
  after a pause carried a place.
- **Fixed afterwards:** Play on an episode played to its end finished it again at once (M121, Later).
- **Not tried:** the real feeds, stations and lectures the checks name, a real phone, `[cast]` and
  `[car]`.
- **Notes:** `uiautomator dump` hangs while the player ticks: pause first. Removing the task with
  `am stack remove` leaves the service playing, as a swipe from recents does. To see a server's
  address change, start the away server only once the book plays from home: Lelap asks both at start.

### Web round (2026-12-25)

- **Build:** the live site and a local release build of `main` after 0.1.7, served with the build's
  own headers, in Playwright's headless Chromium 160, Firefox 162 and WebKit 27.2 (Safari's engine)
  on a Mac, each with an empty library. No phone. “Offline” meant the server, or the proxy in front
  of the live site, was gone.
- **Passed:** both checks that were open for the web app: M6 (Firefox and WebKit) and M126 (a save
  doesn't stutter). The first only with the fix below.
- **Found and fixed** in [#453](https://github.com/lelap-app/lelap/pull/453): in WebKit the web app opened once and never again (“The saved library lost
  part 0.”), as each saved part held the whole database. Libraries saved that way open again.
- **Offline:** the service worker registers, caches all 31 files and starts the app without a
  network in all three browsers, on the live site and on the local build.
- **Still open:** Safari 18.6 can't open the web app at all (M6, Later).
- **Not tried:** Safari itself, an iPhone, and sound by ear.
- **Notes:** in the Claude app's built-in browser `/sw.js` never registers (“An unknown error
  occurred when fetching the script”), though it is served with status 200 and the right type. That
  is the built-in browser, not Lelap: check offline support in an ordinary one. Playwright keeps
  OPFS and service workers only in a persistent context (`launchPersistentContext`). Its Firefox
  ran a save's `export()` in 0.6 to 1.1 s, the same Firefox started plainly in 17 to 46 ms: time
  nothing in Firefox through Playwright.

### Round 10 (2026-12-25)

- **Build:** release builds of `main` after 0.1.7 with the fixes below added as they came, signed
  with a throwaway key, on one Android 17 emulator at phone size. LibriVox books, and made-up tones
  from an add-on, a feed and a WebDAV server on the same computer. Not on a real phone.
- **Passed:** 17 checks: all that were open for an agent in M12, M15, M24, M32, M42 and M49, one in
  M16 and one in M43. Two in M42 only with a fix below.
- **Found and fixed** in [#456](https://github.com/lelap-app/lelap/pull/456): at the largest font, cut tab labels, a word broken in two, “More” pushed off
  the screen and details cut short; switches 27 dp high; LibriVox recordings not found for titles
  with an apostrophe or a bracketed note (needs the services deployed); “0 kB on this phone” after
  a download whose add-on gave no sizes; with 10,000 books, Home reading the whole library again
  for every row and every suggestion, which held the app up for seconds after each start.
- **Still open:** memory while scrolling 10,000 books, about 640 MB against 300 (M43); the cold start
  on a phone, and a measure that tells pauses apart (M126); the car's shelves sent too often (M126,
  Later).
- **Not tried:** two emulators with one Subsonic server (M16), a real phone, `[cast]` and `[car]`.
- **Notes:** a release build has no test library: pull `lelap.db` from a stopped app (`adb root`),
  add the books with `seedBigLibrary` in a throwaway test, and push it back with the app's owner and
  mode. A release build reaches an add-on over plain http only once its host was added as a server.
  Android 17 needs `ACCESS_LOCAL_NETWORK` granted for servers on the computer. Give no numbers from
  a busy Mac: with a load over 10 the same start took from 0.3 to 3.7 s.

### Round 11 (2026-12-25)

- **Build:** 0.1.7 from its tag and the 0.1.8 release branch, built locally and signed with the same
  debug key, on one Android 17 emulator at phone size. One LibriVox book. Not on a real phone, and
  not with the APKs from the release.
- **Passed:** updated in the middle of playback, in chapter 3. The book was at its place, paused, with
  its bookmark and its download, and played on in flight mode. No crashes, and the two APKs ask for
  the same permissions.
- **Finished downloads (M162):** played to its end, the book was under Finished with “Remove these
  (88 MB)”; in flight mode it was not. Remove took it off the phone (88 MB in use became 0) and left
  it in the library. Play then streamed it from the beginning.
- **Not tried:** a book from a server and more than one book in that group, servers, sync, and an
  update straight from 0.1.5 or 0.1.6.
- **Notes:** while a book plays, `uiautomator dump` can return an old screen, with the time standing
  still and Play for Pause. Read the player from a screenshot.

### Round 12 (2026-12-26)

- **Build:** the direct and the F-Droid APK of 0.1.8 from its GitHub release, checked against
  `SHA256SUMS`, on one Android 17 emulator at phone size. Made-up tones from a test add-on and a
  stand-in WebDAV server on the same computer. Not on a real phone, and not against a real server.
- **Passed:** all four checks of M162 and the one open for an agent in M28.
- **Finished downloads (M162):** two books from the add-on and one from the server were under Finished
  with “Remove these (41 MB)”, a fourth, unfinished one under Other downloads. Remove freed 40.9 MB
  and all three then streamed. In flight mode only the server's book was in the group. A book taken
  out of the add-on left the group, though its stream answer from before was good for a day.
- **The two APKs (M28):** installed over each other both ways, twice, without uninstalling. An
  unfinished book went on at 1:35, and only the direct APK asks to install packages.
- **Found:** nothing to fix.
- **Not tried:** a real phone or server, and books of real length.
- **Notes:** `adb reverse` with a server added at `http://127.0.0.1:<port>` lets a release build reach
  an add-on on the same port over plain http. Remove the reverse before flight mode, or the add-on
  still answers. For TalkBack, write touches to the device named `virtio_input_multi_touch_1`, and
  set `pref_log_level` to `2` in its preferences: `ttsOutput` in the log is what it says. On a busy
  Mac an emulator drawing in software (`swiftshader_indirect`) hung and was stopped by its own
  watchdog; `-gpu host` ran well.

### Round 13 (2026-12-27 and 28)

- **Build:** the branch of M163 to M166 before they were merged
  ([#470](https://github.com/lelap-app/lelap/pull/470) to
  [#473](https://github.com/lelap-app/lelap/pull/473)), signed with a test key, on two Android 17
  emulators at phone size. Made-up tones, a stand-in WebDAV server, a LibriVox feed, and the sync
  server run locally. Not on a real phone, and not against a real server.
- **Passed:** all 12 checks of M163 to M166, two of them only with a fix below.
- **Found and fixed:** the Library's magnifier opened Search without the keyboard (#470); in the
  first start, Back on the server form was taken by the welcome behind it (#473).
- **The +10 min button (M165):** pressed on a 5 min timer it showed 15:00, and playback paused 15 min
  after Play, with the last minute fading to −29 dB. Pressed 20 s before the end, at −10 dB, the sound
  was at full a second later.
- **Found, not fixed:** a feed address on plain http is refused with a message that starts with a
  short code name (“qk4: … needs https”), left over from the release build's shortened names.
- **Not tried:** a real phone, a reading tracker with Undo, and Malay.
- **Notes:** a touch written to the emulator needs `ABS_MT_PRESSURE`, or TalkBack ignores it. While
  the sleep timer counts down, `uiautomator dump` is slow or hangs: pause first, or tap by
  coordinates and read a screenshot. On a busy Mac the emulators hung again and
  again during playback, also with `-gpu host`; one started with `-no-audio` ran the 15 minutes
  through.

### Round 14 (2026-12-30)

- **Build:** `66e65477`, whose app code is what 0.2.1 was released from, signed with a test key, on an
  Android 17 emulator at phone size, and a tablet one for M44. The checks that failed at first were run
  again in builds with this round's fixes. The released 0.2.1 itself was not tried on an emulator. A
  stand-in WebDAV server, add-on and feeds, made-up tones, LibriVox, and the web app on lelap.app as
  the second device for sync. Not on a real phone.
- **Passed:** 77 checks in 47 milestones: downloads and playing offline, sync between two devices,
  the sleep timer, chapters, the widget, imports, the first start, Malay, TalkBack and a tablet.
- **Found and fixed** ([#490](https://github.com/lelap-app/lelap/pull/490),
  [#491](https://github.com/lelap-app/lelap/pull/491)): a soundbite or bookmark clip ran on past its
  end with the screen off; dates stayed English in Malay; a podcast that hung couldn't be tried again;
  an add-on's own address at home was refused on plain http; error lines began with code names; every
  database query kept some memory for as long as the app ran, which an import of 300 AntennaPod feeds
  brought to over 3 GB.
- **Found, not fixed:** 10,000 books still take about 380 MB to scroll, against 300 (M43); a process
  killed in the background loses about ten seconds of Stats, since the place is written every 10 s
  there (M51); long pages scroll under the status bar; from reading the code, a server's newer finish may
  not count for a book Lelap already has as finished; “Whole series” keeps an empty answer for days after its
  source refused; a failed download leaves its `.part` file in a chosen folder after moving back; a
  download can say “Waiting for Wi-Fi” while Wi-Fi is on but names can't be looked up; a stored download
  error keeps the language it was written in; on the web, an episode whose file is on plain http (the
  BBC's) says the file may be damaged, and an outro plays on when the browser holds the page up for over
  two seconds just there.
- **Not tried:** a cast speaker (M125, M134, M139, M150, one of M121), a car (M124, part of M99), an hour
  of a real battery (M106), a phone's start time (M126), updates over the air (M70), the official 0.1.0
  builds (M40), and real Jellyfin, Audiobookshelf, Plex and Subsonic servers (M36, M123, M16).
- **Notes:** a big scroll by `input swipe` should start above the tab bar, and slowly: on a busy Mac a fast
  one lands as a tap. A cleared app needs `ACCESS_LOCAL_NETWORK` again, and granting it by adb also
  answers the “nearby devices” question. TalkBack goes off after each `uiautomator dump`. While a tablet
  plays, that dump takes minutes: tap by position from a screenshot. An older build won't install over
  a newer one. A hidden browser tab may hold up the web player, so touch it often.

### Round 15 (2027-01-01)

- **Build:** release builds of `main` at 0.2.2 (`3ee05154`), and the same with the fixes below, signed
  with a test key, on one Android 17 emulator at phone size with 4 GB. The test library of 10,000 books,
  and three made-up books in a folder. Not on a real phone.
- **Measured, all still open:** the cold start and a pause (M126), scrolling (M43) and switching tabs
  (M151). The numbers are in those milestones.
- **Found and fixed** ([#506](https://github.com/lelap-app/lelap/pull/506)): every scan of a folder or server read and wrote again the places in all books
  that were not its own, which held the app up for about 4 s after a start; the Library's index of titles
  was built twice, from nothing, at each change.
- **Found, not fixed:** the car's shelves hold the app up for about 1 s after each change (M126, Later);
  scrolling 10,000 books takes 357 to 386 MB, against 300 (M43).
- **Not tried:** a real phone, and the hand-made list in M43.
- **Notes:** the milliseconds in `Lelap nav:` start when JavaScript hears the tap. To see a freeze, time a
  tap from the computer until its line comes. Processor time of the thread `mqt_v_js`, in
  `/proc/<pid>/task/<tid>/stat`, hardly changes with how busy the computer is. Leave about half a second
  between flings, or each one stops the last and the list hardly moves.

### Round 16 (2027-01-02)

- **Build:** release builds of `main` at `613eb533`, and the same with the changes below, both with
  timers added that are not in the code, signed with a test key, on one Android 17 emulator at phone
  size with 4 GB. The test library of 10,000 books, 13 of them on two made-up servers. Not on a real
  phone.
- **Changed** (#509): the car's shelves and the badges of Home's tiles read their
  books together (M126, Later, with the numbers).
- **Passed:** the shelves sent are the same before and after; they go at once when the app is left; a
  LibriVox book streams, pauses, and stands at its place after a restart.
- **Not tried:** a real phone, a car, a server that answers, a kids profile, and podcasts whose episodes
  have files (the test library's have none; unit tests cover them).
- **Notes:** Gradle doesn't see a change in `packages/core` alone and packs the old JavaScript again: add
  `:app:createBundleReleaseJsAndAssets --rerun`, and look for a new string in the APK's bundle.

### Round 17 (2027-01-02)

- **Build:** a release build of the changes below, signed with a test key, on an Android 17 emulator at
  phone size. Not on a real phone.
- **Changed** (#510): a book's page opens on the source picked last (M56), and a kids profile can't
  choose the audiobooks folder (M37).
- **Passed:** with a book of tones linked to The Secret Garden, a LibriVox recording picked on its page
  was still chosen after leaving the page and after a restart, and played. “Your copy” picked again was
  kept the same way. With that recording gone, and with the add-on gone, the page opened on the copy.
  A kids profile saw the folder's name without “Change”; with the folder gone it was told to ask a
  grown-up, and a tap on that card did nothing. A grown-up still had both buttons.
- **Not tried:** sync between two devices, a downloaded recording with no answer from the add-ons, and a
  slow add-on (unit tests cover their rules), the web app, and TalkBack.

### Round 18 (2027-01-02)

- **Build:** a release build of the change below, signed with a test key, on an Android 17 emulator at
  phone size. Not on a real phone.
- **Changed** (#511): a kids profile can't choose the folder downloads go to, or move them back, and is
  told to ask a grown-up when that folder can't be used (M37).
- **Passed:** with a folder chosen by a grown-up, a kids profile saw its name without “Choose” and “Move
  back”, and downloaded a LibriVox book into it. With the folder gone, the next download failed and
  the kid was told to ask a grown-up, in English and in Malay; the grown-up read what to do. A grown-up
  still had both buttons, and both worked.
- **Not tried:** an SD card, a folder whose permission was taken away, moving with downloads in the
  folder, and TalkBack.
