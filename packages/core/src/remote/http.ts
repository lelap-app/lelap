// HTTP helpers for library servers: injected `fetch`, base64 and errors.
import { utf8ToBytes } from '@noble/hashes/utils.js';

/** fetch, injected: the app passes the platform's, tests pass a fake. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 with padding; not every runtime has `btoa` for UTF-8. */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63];
    out += B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

/** An address without the slashes at its end, so a path can follow. */
export function withoutEndSlashes(url: string): string {
  let end = url.length;
  while (url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export const basicAuth = (username: string, password: string) =>
  `Basic ${toBase64(utf8ToBytes(`${username}:${password}`))}`;

export class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The server's own name for the error, where it gives one (S3). */
    readonly code?: string,
  ) {
    super(message);
  }
}

/**
 * Whether a WebDAV server or an S3 bucket refused the login itself (M36), so a new one would help.
 * WebDAV answers 401 then; 403 is a folder this login may not read. S3 answers 403 for a wrong
 * key, and also when the device's clock is wrong.
 */
export const isLoginRefused = (kind: 'webdav' | 's3', error: unknown): boolean =>
  error instanceof RemoteError &&
  (error.status === 401 ||
    (kind === 's3' && error.status === 403 && error.code !== 'RequestTimeTooSkewed'));

export function failure(status: number, what: string, code?: string): RemoteError {
  if (status === 401 || status === 403) {
    return new RemoteError(status, `The ${what} refused the login (HTTP ${status}).`, code);
  }
  return new RemoteError(status, `The ${what} answered HTTP ${status}.`, code);
}

/**
 * One request and its body within `timeoutMs`. A server that never answers would otherwise keep
 * a screen spinning until the platform gives up, and a network failure becomes a RemoteError
 * with status 0 (also what a browser reports for a CORS refusal); a timeout gets 408.
 */
export async function fetchText(
  fetcher: Fetch,
  url: string,
  init: RequestInit,
  what: string,
  timeoutMs: number,
): Promise<{ response: Response; text: string }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    return { response, text: await response.text() };
  } catch (error) {
    if (timedOut) {
      throw new RemoteError(
        408,
        `The ${what} did not answer within ${Math.round(timeoutMs / 1000)} s.`,
      );
    }
    throw new RemoteError(0, `No answer from the ${what} (${String(error)}).`);
  } finally {
    clearTimeout(timer);
  }
}
