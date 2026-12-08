# @lelap/download

Kotlin Expo module for background downloads with WorkManager, so the queue survives the app
closing. Wi-Fi and charging rules, ranged resume of a `.part` file, a book's files in the app's
private storage or a folder the listener chose (an SD card too), and the battery optimisation
exemption. The app folds the statuses into SQLite; what to download is planned in `@lelap/core`
(`DownloadPlan`).

## Public surface

`src/index.ts`, the module's JavaScript API:

- The queue: `enqueue(job, rules)`, `remove`, `statuses`, `setRules`, `storage`, `directory`.
- Where books live: `location`, `chooseLocation`, `resetLocation`, `releaseOld`, `resumeMove`.
- The battery exemption: `isIgnoringBatteryOptimizations`, `requestBatteryExemption`.
- One-off notifications: `canNotify`, `notify`.

| Kotlin (`android/src/main/java/app/lelap/download/`)  | What                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| `DownloadModule.kt`                                   | The bridge to JavaScript                                       |
| `Downloads.kt`, `DownloadWorker.kt`, `DownloadJob.kt` | Files and work per book; retries with backoff                  |
| `DownloadRules.kt`, `Http.kt`, `HttpDigest.kt`        | Resuming a ranged response; HTTP errors; Digest logins         |
| `NetDownload.kt`                                      | Files from SMB and SFTP servers                                |
| `ServerAddresses.kt`                                  | A server's home and away address                               |
| `Integrity.kt`                                        | The feed's `podcast:integrity` hash, checked once a file is in |
| `Places.kt`, `Folders.kt`, `Mover.kt`                 | Private storage or a chosen folder; moving books between them  |
| `Alerts.kt`                                           | One-off notifications                                          |

## Tests

Unit tests for the pure parts run on the JVM:

```sh
cd apps/app/android && ./gradlew :lelap-download:testDebugUnitTest
```
