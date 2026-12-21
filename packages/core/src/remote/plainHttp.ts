// Plain http on Android only to servers the listener typed on the home network (brief,
// 2026-12-21). Android's own switch is all or nothing, so the app keeps this list and the
// native code refuses every other http address, at each redirect too.
import { hostOf, isLocalAddress, isLocalHost } from './localNetwork';

const normal = (host: string) =>
  host.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '').replace(/\.$/, '');

/** The hosts plain http may reach: those of the given addresses that are on the home network. */
export function plainHttpHosts(addresses: string[]): string[] {
  const hosts = new Set<string>();
  for (const address of addresses) {
    if (!isLocalAddress(address)) continue;
    const host = hostOf(address);
    if (host) hosts.add(normal(host));
  }
  return [...hosts].sort();
}

/** Whether a request to `url` may go out: anything but http, or http to one of `hosts`. */
export function plainHttpAllowed(url: string, hosts: ReadonlySet<string>): boolean {
  if (!/^http:\/\//i.test(url.trim())) return true;
  const host = hostOf(url);
  if (!host) return false;
  const name = normal(host);
  return hosts.has(name) && isLocalHost(name);
}

/** An address typed into a form that needs https: plain http away from the home network. */
export function needsHttps(address: string): boolean {
  return /^http:\/\//i.test(address.trim()) && !isLocalAddress(address);
}
