# Google Play: answers for the console

What to fill in on Google Play (M161), and why. The account is Sayang Studio's organisation
account, verified on 2026-12-10. Check each answer against the app
before submitting it: a later milestone can change what leaves the phone. The store text and
pictures are in `fastlane/metadata/android/en-US/`; the pictures come from
`node .claude/skills/site-screenshots/shoot.mjs --store`.

## Each release

The tag workflow builds and signs the bundle and attaches it to the GitHub release as
`lelap-<version>-play.aab`. Download it there. To the internal test, one of the maintainer's agents
uploads it with the studio's own `scripts/play-upload.mts`, on the maintainer's yes for that version
([how](https://github.com/sayang-studio/studio/blob/main/playbooks/store-release.md#uploading-to-the-internal-test)).
To production, the maintainer promotes or uploads it in Play Console: the script can't. How the app, the
signing key and the first releases were set up is in [M161](milestones/m161.md).

## The build

- Package `app.lelap`, the Android App Bundle `lelap-<version>-play.aab` from `release.yml`,
  signed with the same key as every APK. Play App Signing holds that key too (M161); never let Play
  use one Google made, since F-Droid and the APKs would no longer match Play.
- versionCode `10 × base + 3`, above both APKs of the same release, so a phone moving from a
  direct or F-Droid APK to Play gets an upgrade.
- No `REQUEST_INSTALL_PACKAGES` and no `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` (both restricted on
  Play), and no `SYSTEM_ALERT_WINDOW` in any build. The app finds out at run time that it can't
  install APKs and leaves updates to Play; over-the-air JavaScript updates stay.

## Store listing

| Field               | Answer                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| App name            | “Lelap: Audiobook Player” (30 characters at most). `title.txt` stays “Lelap”: F-Droid shows it, and it is the name on the phone  |
| Short description   | `short_description.txt` (80 characters at most)                                                                                  |
| Full description    | `full_description.txt` with `<ul>`/`<li>` as “• ” lines: Play shows no lists, and the file is over 4000 characters with the tags |
| App icon            | `images/icon.png`, 512 × 512                                                                                                     |
| Feature graphic     | `images/featureGraphic.png`, 1024 × 500                                                                                          |
| Phone screenshots   | All of `images/phoneScreenshots/` in number order: eight, Play's most, 1080 × 1920; no tablet shots yet                          |
| Category            | Music & Audio (Books & Reference would fit audiobooks only, not podcasts)                                                        |
| Contact email       | the privacy address in `apps/site/src/site.ts`                                                                                   |
| Website             | the landing page                                                                                                                 |
| Privacy policy      | the landing page's `/privacy`                                                                                                    |
| AI-generated assets | Yes, all of them: the icon, Lori, the feature graphic and the screenshots' art were made with Claude                             |

## App content

| Question                          | Answer                                                                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Privacy policy                    | The `/privacy` URL.                                                                                                                                                        |
| Ads                               | No ads.                                                                                                                                                                    |
| App access                        | All functionality is available without special access: there is no account. A reviewer lands on the welcome, which adds Lelap's own add-ons with public-domain audiobooks. |
| Content rating                    | See below.                                                                                                                                                                 |
| Target audience                   | 13–15, 16–17 and 18 and over. Not designed for children: a kids profile is a restriction an adult sets up on their own phone, so say No to “appeals to children”.          |
| News app                          | No.                                                                                                                                                                        |
| Government, financial, health app | No.                                                                                                                                                                        |
| Data safety                       | See below.                                                                                                                                                                 |
| Foreground services               | See below.                                                                                                                                                                 |
| Account deletion                  | Not asked: the app has no accounts. Sync uses a key shared between the listener's devices, not an account.                                                                 |

## Content rating (IARC)

Category “All other app types”. Lelap ships no stories of its own; the audio comes from the sources
the listener adds. Answer No to violence, sexuality, language, drugs and gambling, and No to
interaction between users, sharing the user's location and digital purchases. If the
questionnaire asks whether users can reach content from the internet the developer doesn't
control, answer Yes: podcasts and add-ons are chosen by the listener. Expect Everyone or Teen
depending on that last answer.

The IARC contact is the privacy address. The questionnaire also asks about cash rewards, being a
browser or search engine, and being a news or education product: No to each. Result on
2026-12-09: PEGI 3, ESRB Everyone, USK 0, IARC 3+.

## Data safety

Google counts data as collected when the app sends it off the phone, also when a library does it. Two
exceptions need no answer: data used only on the phone, and data sent end-to-end encrypted.
[Google's help][data-safety] was read again on 2026-12-25, and two things in it change the answer given
on 2026-12-09, which was No:

- Data processed “ephemerally” (in memory only, for that one request) must still be declared. It is
  only left out of what the store page shows.
- That the listener started a transfer exempts it from sharing, not from collection.

Answer: “Does your app collect or share any of the required user data types?” **Yes**: collected, not
shared, all of it for app functionality only.

| Data type                                | What it is                                                                                                                                                               | Ephemeral | Required or optional |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | -------------------- |
| Personal info: User IDs                  | The accounts behind the Hardcover, gPodder and BookWyrm add-ons on our catalog server                                                                                    | No        | Optional             |
| App activity: In-app search history      | Searches sent to our add-ons; the answers are cached by what was asked, for up to a week, without who asked                                                              | No        | Required             |
| App activity: Other actions              | The items opened (cached the same way) and, with one of those three add-ons, what is played, how far, and ratings, which are passed on and not kept                      | No        | Required             |
| App info and performance: Crash logs     | Expo's updater sends the error from a failed start with its next check (`Expo-Fatal-Error`); our server ignores it                                                       | Yes       | Required             |
| Device or other IDs: Device or other IDs | Sync's random ID per device, kept next to the encrypted data; and the random ID per install that Expo's updater sends with each check (`EAS-Client-ID`), which we ignore | No        | Required             |

“Required” stands wherever some of the data goes without the listener choosing it, as Google asks.

- **The Hardcover sign-in** alone would change the answer. Google's list has no type for sign-in
  tokens; User IDs is the closest, as they stand for one person's account. Our server keeps them
  encrypted for up to 190 days unused, but opens them to use them, so they aren't end-to-end encrypted.
- **Encrypted in transit:** Yes, every service of ours is https only.
- **Can users ask for deletion:** Yes: “Reset sync” in the app, and the privacy address.
- **Account creation:** the app has no accounts.

What stays out of the form:

- **The library, progress and bookmarks in sync** are encrypted on the phone and our server can't read
  them. Groups idle for 2 years are deleted, and “Reset sync” deletes the old group at once; stopping
  sync on a device leaves it on the server.
- **Third-party add-ons, podcasts, Audiobookshelf and other servers** are added by the listener, who
  sends to them directly under their own privacy policies; we never get that data.
- **The proxy** for feeds and covers is used by the web app only.
- **The diagnostics log** never leaves the phone unless the listener shares the file.

## Foreground services

Play asks for each type in the manifest, with a description and a short video of the feature.

| Type            | Where                                                                      | What the listener sees                                                                                                                                                                           |
| --------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mediaPlayback` | `modules/audio`, the Media3 playback service                               | Playing a book or episode with the screen off or from Android Auto, with the media notification. Video: start a book, lock the phone, the notification's controls.                               |
| `dataSync`      | `modules/download` and `modules/library`, WorkManager's foreground service | Downloading a book for offline listening, with a progress notification; finding chapters from silences in a book without chapter marks. Video: download a book, leave the app, the notification. |

In the form: Data sync, Network processing, Other (downloads) and Local processing, Other
(chapters from silences); Media playback, Media playback. Each needs a video link; the three
videos are in the maintainer's Google Drive, shared with anyone who has the link.

Both start from something the listener did and show a notification while they run; neither can
be deferred without the listener noticing (audio would stop, a download would wait until the app
is opened again).

## Local network access

From 2027-08-25 Play wants [a declaration][local-network] from apps that target Android 17 and ask
for `ACCESS_LOCAL_NETWORK`. The form isn't in Play Console yet (looked on 2026-12-23): Google says it
prompts for it in June 2027. Its two questions are already public, and these are the answers.

**Which user-facing features need the permission?** Media casting, and Other: the listener's own
library servers at home.

**Why is a device picker not sufficient?**

> Lelap plays audiobooks and podcasts from servers the user runs at home, and casts them to speakers
> at home. A picker covers neither.
>
> Home servers: the user types the address of their own server (SMB, SFTP, WebDAV, Audiobookshelf,
> Jellyfin and others). Many of these are not announced over mDNS, so NsdManager's picker can't list
> them. Lelap connects to the same server again later to look for new books, to download and to play.
>
> Casting: Sonos and other UPnP/DLNA speakers are found with SSDP, which NsdManager's picker doesn't
> cover. The user can choose several speakers at once. For a book stored on the phone, the speaker
> fetches the audio from the phone, which means accepting incoming local connections. Lelap doesn't
> use the Google Cast SDK, so the System Output Switcher is not an option.
>
> Lelap asks only when the user opens the cast list or uses a server at home, and explains why first.
> It looks for speakers only while the cast list is open, and connects only to the servers the user
> added and the speakers they chose. The speakers it finds are remembered on the phone only. If the
> user turns on sync, their library is end-to-end encrypted, so we can't read it. Without the
> permission the rest of the app works as before.

Check the answers against the app again before sending them. The help page also says the Output
Switcher is not required for casting.

[data-safety]: https://support.google.com/googleplay/android-developer/answer/10787469
[local-network]: https://support.google.com/googleplay/android-developer/answer/16935362

## Add-ons and code from outside Play

The Device and Network Abuse policy forbids an app to download executable code from anywhere but
Play, with an exception for code that runs in a virtual machine or an interpreter with only
indirect access to Android APIs, such as JavaScript in a WebView or a browser. Lelap fits that
exception, and the answer for a review question is:

- **Add-ons are web services or JavaScript in a sandbox.** Most add-ons are HTTP services that
  return JSON (catalogs, metadata, links to audio); no code from them runs on the phone. An in-app
  add-on is JavaScript that runs in an Android WebView, with network only to the hosts its
  manifest declares and no access to Android APIs, files or other apps; the app reads its answers
  as JSON checked against a schema. It can't change what the app does beyond that protocol.
- **No native code is ever downloaded.** Every Kotlin and native library is in the bundle Play
  reviews.
- **Over-the-air updates** are code-signed JavaScript bundles from our own server for the same
  native build (expo-updates), run by the app's JavaScript engine. They fix bugs and change the
  interface; they never change the app's purpose, and a build with new native code goes through
  Play. Listeners can turn them off in Settings, Backup and updates.
- **No add-on directory.** The app comes with Lelap's own add-ons for open sources (LibriVox,
  Internet Archive, Podcast Index, Open Library) and installs others only from a URL the listener
  enters.

The same points answer a question about copyrighted content: the app plays what the listener
adds, its own add-ons reach only public-domain and openly licensed sources, and the copyright
address on the landing page handles notices.
