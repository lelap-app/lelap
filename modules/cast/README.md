# @lelap/cast

Kotlin Expo module for casting with open protocols only, no Google Cast SDK: UPnP for Sonos and
DLNA renderers, an own Cast v2 client for Google Cast speakers, and FCast receivers. Speaker groups
across them, and a small LAN server for files on the phone, also for parts the phone renders with
its sound effects. `@lelap/audio`'s playback service plays through `CastLink` while casting, so the
media session (notification, lock screen, car) controls the receiver.

## Public surface

`src/index.ts`, the module's JavaScript API:

- Discovery: `startDiscovery`, `stopDiscovery`, `devices`, `addDevicesListener`,
  `discoveryReport`, `takeDiagnostics`, `addDiscoveryListener`.
- Android 17's local network permission: `localNetworkAccess`, `requestLocalNetworkAccess`;
  calls refused for it fail with `LOCAL_NETWORK_DENIED`.
- Sessions: `connect` (one speaker or several), `join`, `leave`, `session`, `setVolume`,
  `disconnect`, `addStatusListener`. A Cast speaker that fails device authentication fails with
  `CAST_UNTRUSTED` unless asked to connect `anyway`.

| Kotlin (`android/src/main/java/app/lelap/cast/`) | What                                         |
| ------------------------------------------------ | -------------------------------------------- |
| `Discovery.kt`, `Ssdp.kt`, `NsdServices.kt`      | Finding speakers                             |
| `Upnp.kt`, `MiniHttp.kt`                         | UPnP control over plain HTTP on the LAN      |
| `GoogleCast.kt`, `CastAuth.kt`                   | The Cast v2 client and device authentication |
| `FCast.kt`                                       | FCast receivers                              |
| `Group.kt`                                       | Speaker groups                               |
| `MediaServer.kt`                                 | The LAN file server                          |
| `CastLink.kt`                                    | The link the playback service plays through  |

## Tests

Unit tests for the pure parts run on the JVM:

```sh
cd apps/app/android && ./gradlew :lelap-cast:testDebugUnitTest
```

Casting itself needs speakers on the network: those checks are `[cast]` open checks in the
milestone files.
