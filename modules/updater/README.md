# @lelap/updater

Kotlin Expo module for in-app APK updates of the direct and F-Droid builds: it downloads a release
APK, checks its SHA-256 and hands it to PackageInstaller. What to install comes from the downloads
host's `latest.json` or `beta.json` (see [`docs/architecture.md`](../../docs/architecture.md#pipelines)).

## Public surface

`src/index.ts`, the module's JavaScript API:

- `versionCode()`: this build's Android versionCode.
- `selfUpdates()`: whether this install updates itself (not a Play install).
- `canInstall()`, `openInstallSettings()`: Android's “unknown apps” setting for Lelap.
- `pickAbi(offered)`: which of a release's APKs this device installs.
- `install(url, sha256, size)`: download, check and install; `lastError()` says why the last
  install failed, in the profile's language.

| Kotlin (`android/src/main/java/app/lelap/updater/`) | What                                         |
| --------------------------------------------------- | -------------------------------------------- |
| `UpdaterModule.kt`                                  | Download, check, hand to PackageInstaller    |
| `InstallResultReceiver.kt`, `InstallFailure.kt`     | PackageInstaller's answer, and why it failed |
| `AbiChoice.kt`, `Checksum.kt`, `SelfUpdates.kt`     | Pure parts, tested on the JVM                |

## Tests

```sh
cd apps/app/android && ./gradlew :lelap-updater:testDebugUnitTest
```
