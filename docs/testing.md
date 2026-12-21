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
`adb`, desktop Chrome and test servers it starts itself, `(you)` when it needs the maintainer
(calls, headphones, the car, speakers, listening by ear, real accounts and servers, a second
device, other browsers, a release tag).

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
