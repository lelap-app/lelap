# modules

Native Kotlin modules for the Expo app:

- `audio`: Media3 `MediaLibraryService`, audio focus and ducking, gapless parts, the sleep timer fade.
- `library`: folder access, tags and chapters for the local library.
- `download`: background downloads with WorkManager, Wi-Fi and charging rules, Range resume.
- `widget`: home screen widget and Quick Settings tile; they read what plays from `audio`.
- `bluetooth`: connected Bluetooth audio devices, their battery level and whether one is a car;
  opt-in, with the nearby devices permission.
- `netfs`: SMB 2 and 3 (smbj) and SFTP (sshj) servers: the folder walk, a Media3 data source that
  reads at any offset, and shared connections for the player, downloads, tags and casting. Also
  `LocalNetwork`, Android 17's local network permission check, shared by casting and downloads,
  and `AddonFetch`, the fetch of add-ons inside the app, which keeps their declared hosts off the
  home network.
- `cast`: casting with open protocols only: UPnP for Sonos and DLNA, our own Cast v2 client for
  Google Cast speakers, FCast; a small LAN server for files on the phone. No Google Cast SDK.
  `audio`'s playback service plays through its `CastLink` while casting, so the media session
  (notification, lock screen, car) controls the receiver.
- `updater`: in-app APK updates of the direct and F-Droid builds.
- `text`: the profile's language for notifications, the widget, the tile and Android Auto.
- `headless`: add-on sandboxes and server tasks while no screen of the app is up.
- `fold`: a foldable's hinge, through Jetpack WindowManager.
- `bars`: the navigation buttons' colour, for Lelap's theme rather than the phone's dark mode.
- `boxes`: text boxes that tell TalkBack of their words only when they change.

See [`docs/architecture.md`](../docs/architecture.md) and [`docs/brief.md`](../docs/brief.md).
