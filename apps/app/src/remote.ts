// Where a file plays from and what to send with it, for servers that need a login.
import {
  addonFileAccess,
  addonLogin,
  addonSourceHosts,
  audiobookshelfStream,
  jellyfinStream,
  listRoots,
  netfsHeaders,
  parseS3Uri,
  presignGet,
  type RemoteSource,
  sameAddonCode,
  type SealedStreamHeaders,
  streamHeadersFor,
  streamHeadersFrom,
  webdavHeaders,
} from '@lelap/core';
import { Platform } from 'react-native';

import { atAddressInUse, otherAddressUri } from './addresses';
import { locatedUri } from './addonLocate';
import { codeFingerprint, declaredHosts, sourceManifest } from './addonSources';
import { db } from './db';

/**
 * Where a file plays from and what to send with it. `private`: the address itself carries a login,
 * so it goes nowhere but its server (a cast receiver gets the file through the phone).
 */
export type FileAccess = { uri: string; headers: Record<string, string>; private?: boolean };

/** The servers, read from the database at the first ask. */
export type Roots = () => ReturnType<typeof listRoots>;

/** One read of the servers for the loads of many books made in one go (M126); never kept. */
export function rootsOnce(): Roots {
  let roots: ReturnType<Roots> | null = null;
  return () => (roots ??= listRoots(db));
}

function remoteOf(rootId: string | null, roots: Roots = () => listRoots(db)): RemoteSource | null {
  if (!rootId) return null;
  const root = roots().find((r) => r.id === rootId);
  // SMB and SFTP without their password would only make failed logins, which servers count.
  if (root?.needsLogin && (root.remote?.type === 'smb' || root.remote?.type === 'sftp'))
    return null;
  return root?.remote ?? null;
}

/**
 * A file's playable address: a WebDAV, SMB or SFTP file with its login as a header, an S3 object as a fresh
 * pre-signed link, a Jellyfin item with its token (a header on the phone; in the address in a
 * browser, whose audio element can't send headers), an Audiobookshelf track the same way with its
 * API key, a file from an add-on inside the app with the headers and query parameters it asked
 * for (only on its own hosts), anything else as stored. `known` is what the caller read already.
 */
export function fileAccess(
  file: { uri: string; rootId: string | null; bookId?: string | null },
  now = Date.now(),
  known: { roots?: Roots; streamHeaders?: SealedStreamHeaders | null } = {},
): FileAccess {
  const remote = remoteOf(file.rootId, known.roots);
  if (remote?.type === 'addon') {
    // Another file under the add-on's ID gets none of the login entered for the old one.
    const trusted = sameAddonCode(remote, codeFingerprint(remote.addonUrl));
    const manifest = trusted ? sourceManifest(remote.addonUrl) : null;
    const hosts = manifest ? addonSourceHosts(manifest, remote.settings) : [];
    // Where the add-on located the file before the book loaded (M100); left out: no login.
    const located = file.rootId ? locatedUri(file.rootId, file.uri) : undefined;
    if (located === null) return { uri: file.uri, headers: {} };
    // The stored address never has the login in it; it is added here, as late as possible.
    return addonFileAccess(located ?? file.uri, addonLogin(remote), hosts, Platform.OS !== 'web');
  }
  if (!remote && file.bookId) {
    const headers =
      known.streamHeaders === undefined
        ? streamHeadersFor(db, file.bookId, file.uri, declaredHosts)
        : streamHeadersFrom(known.streamHeaders, file.uri, declaredHosts);
    return { uri: file.uri, headers };
  }
  // A server with two addresses plays from the one that answered last (M146); the stored
  // address is always its own.
  const uri = file.rootId ? atAddressInUse(file.rootId, remote, file.uri) : file.uri;
  const addressed = serverAccess(remote, uri);
  if (addressed) return addressed;
  if (remote?.type === 's3') {
    const object = parseS3Uri(file.uri);
    if (object) return { uri: presignGet(remote, object.key, now), headers: {} };
  }
  return { uri: file.uri, headers: {} };
}

/** A file of a server that takes two addresses (M146), at `uri`: with its login. */
function serverAccess(remote: RemoteSource | null, uri: string): FileAccess | null {
  if (remote?.type === 'webdav') return { uri, headers: webdavHeaders(remote) };
  // SMB and SFTP: the login travels as a header to native code; these addresses are never HTTP.
  if (remote?.type === 'smb' || remote?.type === 'sftp')
    return { uri, headers: netfsHeaders(remote) };
  if (remote?.type === 'jellyfin') return jellyfinStream(remote, uri, Platform.OS !== 'web');
  if (remote?.type === 'audiobookshelf') {
    return audiobookshelfStream(remote.token, uri, Platform.OS !== 'web');
  }
  return null;
}

/**
 * The same file at its server's other address, the one not in use now, or null for a server with
 * one address. A download held for Wi-Fi or a charger tries it when the first is silent as it
 * starts, so it takes the address that answers then, not the one used when it was queued.
 */
export function fileAccessElsewhere(file: {
  uri: string;
  rootId: string | null;
}): FileAccess | null {
  if (!file.rootId) return null;
  const remote = remoteOf(file.rootId);
  const other = otherAddressUri(file.rootId, remote, file.uri);
  return other === null ? null : serverAccess(remote, other);
}
