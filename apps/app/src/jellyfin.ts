// Whether a Jellyfin server still takes the login Lelap keeps for it.
import { isKeyRefused, type RemoteSource, setServerRefused } from '@lelap/core';

import { db } from './db';

/**
 * Notes whether a Jellyfin server took its token (M36): one it refused, such as after a new
 * password, shows “Log in” in Settings, and the mark goes as soon as a request works again.
 * `remote` is the server as the request had it. Rethrows the error, if any.
 */
export async function withLogin<T>(
  rootId: string,
  remote: RemoteSource,
  request: Promise<T>,
): Promise<T> {
  try {
    const result = await request;
    setServerRefused(db, rootId, null, Date.now());
    return result;
  } catch (error) {
    if (isKeyRefused(error)) setServerRefused(db, rootId, 'login', Date.now(), remote);
    throw error;
  }
}
