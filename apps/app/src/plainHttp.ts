// Plain http on Android only to the listener's servers on the home network (brief, 2026-12-21).
import {
  addonSourceHosts,
  listRoots,
  needsHttps,
  plainHttpHosts,
  remoteAddresses,
} from '@lelap/core';
import { Platform } from 'react-native';

import { sourceManifest } from './addonSources';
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

/**
 * Hands the native code the hosts plain http may reach: the servers' home addresses, and
 * [extra] for a form being checked before it is saved. Call after servers change.
 */
export function updatePlainHttp(extra: string[] = []): void {
  if (Platform.OS !== 'android') return;
  setPlainHttpHosts(plainHttpHosts([...serverAddresses(), ...extra]));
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
