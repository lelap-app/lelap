// Plain http on Android only to the listener's servers on the home network (brief, 2026-12-21).
import {
  addonSourceHosts,
  listAddons,
  listRoots,
  needsHttps,
  plainHttpHosts,
  remoteAddresses,
  savedSettingHosts,
} from '@lelap/core';
import { setUpWithSettings } from '@lelap/sdk';
import { Platform } from 'react-native';

import { codeFingerprint, sourceManifest } from './addonSources';
import { db } from './db';
import { t } from './i18n';
import { setPlainHttpHosts } from './platform/netfs';

function serverAddresses(): string[] {
  return listRoots(db).flatMap((root) => {
    const remote = root.remote;
    if (!remote) return [];
    if (remote.type !== 'addon') return remoteAddresses(remote);
    const manifest = sourceManifest(remote.addonUrl);
    return manifest ? addonSourceHosts(manifest, remote.settings) : [];
  });
}

/** The addresses typed in the settings of add-ons inside the app, such as Home shelf's (M104). */
function addonAddresses(): string[] {
  return listAddons(db).flatMap(({ url }) => {
    const manifest = sourceManifest(url);
    return manifest && setUpWithSettings(manifest)
      ? savedSettingHosts(db, url, manifest, codeFingerprint(url))
      : [];
  });
}

/**
 * Hands the native code the hosts plain http may reach: the home addresses of servers and
 * of add-ons' own settings, and [extra] for a form being checked before it is saved. Call after
 * either changes.
 */
export function updatePlainHttp(extra: string[] = []): void {
  if (Platform.OS !== 'android') return;
  setPlainHttpHosts(plainHttpHosts([...serverAddresses(), ...addonAddresses(), ...extra]));
}

/** The first typed address that needs https, said in the listener's words; null when none does. */
export function httpsNeeded(addresses: string[]): string | null {
  if (Platform.OS !== 'android') return null;
  const address = addresses.find(needsHttps);
  return address === undefined
    ? null
    : t('{address} needs https. Lelap uses plain http only for servers on your home network.', {
        address: address.trim(),
      });
}

/** Whether a typed address goes over plain http, so its login is not encrypted. */
export const isPlainHttp = (address: string) => /^http:\/\//i.test(address.trim());
