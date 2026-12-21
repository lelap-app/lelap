// Plain http on Android only to the listener's servers on the home network (brief, 2026-12-21).
import {
  addonSourceHosts,
  listRoots,
  needsHttps,
  plainHttpAllowed,
  plainHttpHosts,
  remoteAddresses,
} from '@lelap/core';
import { Platform } from 'react-native';

import { sourceManifest } from './addonSources';
import { db } from './db';
import { t } from './i18n';
import { setPlainHttpHosts } from './platform/netfs';

let hosts = new Set<string>();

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
  const list = plainHttpHosts([...serverAddresses(), ...extra]);
  hosts = new Set(list);
  setPlainHttpHosts(list);
}

/** Whether a download Expo makes may go to [url]; the browser has its own rules. */
export function mayUsePlainHttp(url: string): boolean {
  return Platform.OS !== 'android' || plainHttpAllowed(url, hosts);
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

/** Refuses a download to an http address that isn't one of the servers at home. */
export function checkPlainHttp(url: string): void {
  if (!mayUsePlainHttp(url)) {
    throw new Error(
      t('{address} needs https. Lelap uses plain http only for servers on your home network.', {
        address: url,
      }),
    );
  }
}
